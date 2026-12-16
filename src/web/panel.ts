// Elementos extras só da versão web: aviso de carregamento e o painel
// "Logins de teste" do ambiente de demonstração.
import { TEST_LOGINS, SAMPLE_CSV } from "./seed";
import { removeBytes } from "./storage";
import { openLabels } from "./labels";

export function busy(text: string) {
  let el = document.getElementById("web-busy");
  if (!text) return el?.remove();
  if (!el) {
    el = document.createElement("div");
    el.id = "web-busy";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.textContent = text;
}

export function showTestPanel() {
  if (document.getElementById("web-test-panel")) return;
  const panel = document.createElement("aside");
  panel.id = "web-test-panel";
  panel.innerHTML = `
    <button type="button" class="toggle" aria-expanded="true">Logins de teste</button>
    <div class="body">
      <p>Ambiente de <b>demonstração</b> com dados fictícios de 30 dias.</p>
      <table>
        <thead><tr><th>Login</th><th>Senha</th><th>Perfil</th></tr></thead>
        <tbody>${TEST_LOGINS.map(
          (u) =>
            `<tr><td><code>${u.login}</code></td><td><code>${u.password}</code></td><td>${u.role}</td></tr>`,
        ).join("")}</tbody>
      </table>
      <button type="button" class="labels" data-action="labels">Imprimir etiquetas com código de barras</button>
      <div class="actions">
        <button type="button" data-action="csv">Baixar CSV de exemplo</button>
        <button type="button" data-action="reset">Recriar dados de teste</button>
      </div>
    </div>`;
  const toggle = panel.querySelector<HTMLButtonElement>(".toggle")!;
  const setOpen = (open: boolean) => {
    panel.classList.toggle("closed", !open);
    toggle.setAttribute("aria-expanded", String(open));
    localStorage.setItem("supererp-painel-teste", open ? "aberto" : "fechado");
  };
  // Em telas menores começa recolhido para não cobrir o botão Entrar.
  const saved = localStorage.getItem("supererp-painel-teste");
  setOpen(saved ? saved === "aberto" : window.innerWidth >= 1280);
  toggle.onclick = () => setOpen(panel.classList.contains("closed"));
  panel.querySelector<HTMLButtonElement>('[data-action="labels"]')!.onclick =
    openLabels;
  panel.querySelector<HTMLButtonElement>('[data-action="csv"]')!.onclick =
    () => {
      const url = URL.createObjectURL(
        new Blob(["﻿" + SAMPLE_CSV], { type: "text/csv;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "produtos-exemplo.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
  panel.querySelector<HTMLButtonElement>('[data-action="reset"]')!.onclick =
    async () => {
      if (
        !confirm(
          "Apagar tudo o que foi feito na demonstração e recriar os dados de teste do zero?",
        )
      )
        return;
      await removeBytes("demonstracao");
      location.reload();
    };
  document.body.append(panel);
  // Só aparece na tela de login: depois de entrar, sai da frente do caixa.
  const sync = () => {
    panel.hidden = !document.querySelector(
      'input[autocomplete="current-password"]',
    );
  };
  new MutationObserver(sync).observe(document.body, {
    childList: true,
    subtree: true,
  });
  sync();
}
