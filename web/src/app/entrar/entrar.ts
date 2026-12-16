import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api, mensagemDeErro } from '../api';

@Component({
  selector: 'app-entrar',
  imports: [FormsModule],
  templateUrl: './entrar.html',
  styleUrl: './entrar.css',
})
export class Entrar {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected email = '';
  protected senha = '';
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected async enviar(): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.erro.set(null);
    try {
      await this.api.entrar(this.email, this.senha);
      this.senha = '';
      await this.api.carregarEu();
      await this.router.navigateByUrl('/');
    } catch (erro) {
      this.erro.set(mensagemDeErro(erro, 'Não foi possível entrar.'));
    } finally {
      this.enviando.set(false);
    }
  }
}
