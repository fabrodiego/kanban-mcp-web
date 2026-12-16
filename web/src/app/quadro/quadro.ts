import { Component, computed, DestroyRef, effect, HostListener, inject, input, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Api, mensagemDeErro } from '../api';
import { dataHora, haQuanto, nomeProjeto, ROTULO, STATUS, type Card, type Evento, type Status } from '../modelos';

const ATUALIZAR_A_CADA_MS = 30_000;

@Component({
  selector: 'app-quadro',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './quadro.html',
  styleUrl: './quadro.css',
})
export class QuadroPagina {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  /** Vem da rota /p/:projeto. */
  readonly projeto = input<string>();

  protected readonly eu = this.api.eu;
  protected readonly cards = signal<Card[]>([]);
  protected readonly carregando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly atualizadoEm = signal<number | null>(null);
  protected readonly agora = signal(Date.now());

  protected readonly selecionado = signal<number | null>(null);
  protected readonly detalhe = signal<{ card: Card; historico: Evento[] } | null>(null);
  protected readonly erroDetalhe = signal<string | null>(null);

  protected readonly status = STATUS;
  protected readonly rotulo = ROTULO;
  protected readonly nomeProjeto = nomeProjeto;
  protected readonly dataHora = dataHora;

  protected readonly colunas = computed(() => {
    const porStatus = new Map<Status, Card[]>(STATUS.map((s) => [s, []]));
    for (const c of this.cards()) porStatus.get(c.status)?.push(c);
    return STATUS.map((s) => ({ status: s, cards: porStatus.get(s)! }));
  });

  protected readonly atualizadoTexto = computed(() => {
    const t = this.atualizadoEm();
    return t ? haQuanto(new Date(t).toISOString(), this.agora()) : '';
  });

  protected readonly resumo = computed(() => {
    const cs = this.cards();
    const n = (s: Status) => cs.filter((c) => c.status === s).length;
    return { andamento: n('em_andamento'), bloqueio: n('impedido_bloqueio'), publicacao: n('impedido_publicacao') };
  });

  constructor() {
    effect(() => {
      const projeto = this.projeto();
      this.cards.set([]);
      this.fechar();
      if (projeto) void this.carregar(projeto);
    });
    const timer = setInterval(() => {
      this.agora.set(Date.now());
      const projeto = this.projeto();
      if (projeto && document.visibilityState === 'visible') void this.carregar(projeto, true);
    }, ATUALIZAR_A_CADA_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private async carregar(projeto: string, silencioso = false): Promise<void> {
    if (!silencioso) this.carregando.set(true);
    try {
      const cards = await this.api.cards(projeto);
      if (projeto !== this.projeto()) return;
      this.cards.set(cards);
      this.erro.set(null);
      this.atualizadoEm.set(Date.now());
      this.agora.set(Date.now());
    } catch (erro) {
      if (!silencioso) this.erro.set(mensagemDeErro(erro, 'Não foi possível carregar o quadro.'));
    } finally {
      this.carregando.set(false);
    }
  }

  protected recarregar(): void {
    const projeto = this.projeto();
    if (projeto) void this.carregar(projeto);
  }

  protected async abrir(card: Card): Promise<void> {
    this.selecionado.set(card.id);
    this.detalhe.set(null);
    this.erroDetalhe.set(null);
    try {
      const d = await this.api.card(card.id);
      if (this.selecionado() === card.id) this.detalhe.set(d);
    } catch (erro) {
      this.erroDetalhe.set(mensagemDeErro(erro, 'Não foi possível abrir o card.'));
    }
  }

  protected fechar(): void {
    this.selecionado.set(null);
    this.detalhe.set(null);
  }

  @HostListener('document:keydown.escape')
  protected aoEsc(): void {
    this.fechar();
  }

  protected async sair(): Promise<void> {
    await this.api.sair();
    await this.router.navigate(['/entrar']);
  }

  protected ha(iso: string): string {
    return haQuanto(iso, this.agora());
  }

  protected acao(e: Evento): string {
    if (e.tipo === 'criado') return `criou em ${ROTULO[e.para_status!]}`;
    if (e.tipo === 'movido') return `${ROTULO[e.de_status!]} → ${ROTULO[e.para_status!]}`;
    return 'atualizou';
  }
}
