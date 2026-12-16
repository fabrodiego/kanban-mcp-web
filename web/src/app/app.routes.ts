import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { Api } from './api';
import { Entrar } from './entrar/entrar';
import { QuadroPagina } from './quadro/quadro';

const logado: CanActivateFn = async () => {
  const api = inject(Api);
  const eu = api.eu() ?? (await api.carregarEu());
  return eu ? true : inject(Router).createUrlTree(['/entrar']);
};

/** Raiz: abre o primeiro projeto a que a pessoa tem acesso. */
const primeiroProjeto: CanActivateFn = async () => {
  const api = inject(Api);
  const router = inject(Router);
  const eu = api.eu() ?? (await api.carregarEu());
  if (!eu) return router.createUrlTree(['/entrar']);
  return eu.projetos[0] ? router.createUrlTree(['/p', eu.projetos[0]]) : true;
};

export const routes: Routes = [
  { path: 'entrar', component: Entrar, title: 'Entrar · Kanban MCP' },
  { path: 'p/:projeto', component: QuadroPagina, canActivate: [logado] },
  { path: '', pathMatch: 'full', component: QuadroPagina, canActivate: [primeiroProjeto] },
  { path: '**', redirectTo: '' },
];
