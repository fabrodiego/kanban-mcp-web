import { HttpClient, HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { catchError, throwError } from 'rxjs';
import type { Card, Eu, Evento } from './modelos';

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  /** Usuário logado (null = não sabemos ainda ou saiu). */
  readonly eu = signal<Eu | null>(null);

  async carregarEu(): Promise<Eu | null> {
    try {
      const eu = await firstValueFrom(this.http.get<Eu>('/api/eu'));
      this.eu.set(eu);
      return eu;
    } catch {
      this.eu.set(null);
      return null;
    }
  }

  entrar(email: string, senha: string): Promise<unknown> {
    return firstValueFrom(this.http.post('/api/login', { email, senha }));
  }

  async sair(): Promise<void> {
    await firstValueFrom(this.http.post('/api/sair', {})).catch(() => undefined);
    this.eu.set(null);
  }

  cards(projeto: string): Promise<Card[]> {
    return firstValueFrom(this.http.get<Card[]>(`/api/projetos/${encodeURIComponent(projeto)}/cards`));
  }

  card(id: number): Promise<{ card: Card; historico: Evento[] }> {
    return firstValueFrom(this.http.get<{ card: Card; historico: Evento[] }>(`/api/cards/${id}`));
  }
}

/** Sessão expirou em qualquer chamada (fora o login): volta para a tela de entrar. */
export const sessaoInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const api = inject(Api);
  return next(req).pipe(
    catchError((erro: unknown) => {
      if (erro instanceof HttpErrorResponse && erro.status === 401 && !req.url.endsWith('/api/login') && !req.url.endsWith('/api/eu')) {
        api.eu.set(null);
        void router.navigate(['/entrar']);
      }
      return throwError(() => erro);
    }),
  );
};

export function mensagemDeErro(erro: unknown, padrao: string): string {
  if (erro instanceof HttpErrorResponse) {
    if (erro.status === 0) return 'Sem conexão com o servidor.';
    if (erro.status === 429) return 'Muitas tentativas. Espere alguns minutos.';
    const msg = (erro.error as { erro?: string } | null)?.erro;
    if (msg) return msg;
  }
  return padrao;
}
