// Formulário modal simples no estilo do painel. Resolve com os valores ou null.
export function formulario(titulo, campos, inicial = {}) {
  return new Promise((resolve) => {
    const tema = document.querySelector('.mj')?.getAttribute('data-tema') || 'escuro';
    const dlg = document.createElement('dialog');
    dlg.className = 'mj';
    dlg.setAttribute('data-tema', tema);
    dlg.style.cssText = 'border:1px solid var(--line2);border-radius:12px;padding:0;max-width:560px;width:calc(100% - 32px);background:var(--s1);color:var(--tx)';
    const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const campo = ([k, rot, tipo, opcoes]) => {
      const v = inicial[k] ?? '';
      const base = 'style="font:inherit;padding:8px 10px;border-radius:8px;border:1px solid var(--line2);background:var(--s2);color:var(--tx);width:100%;box-sizing:border-box"';
      const input = tipo === 'select'
        ? `<select name="${k}" ${base}>${opcoes.map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`
        : `<input name="${k}" type="${tipo || 'text'}" value="${esc(tipo === 'date' && v ? String(v).slice(0, 10) : v)}" ${base}>`;
      return `<label class="col" style="gap:4px"><span class="lbl">${rot}</span>${input}</label>`;
    };
    dlg.innerHTML = `<form method="dialog" class="col" style="gap:12px;padding:20px">
      <div class="card-h"><h2>${titulo}</h2></div>${campos.map(campo).join('')}
      <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn min" value="cancelar">cancelar</button><button class="btn pri" value="ok">salvar</button></div></form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => {
      const ok = dlg.returnValue === 'ok';
      const out = ok ? Object.fromEntries(new FormData(dlg.querySelector('form'))) : null;
      dlg.remove();
      resolve(out);
    });
    dlg.showModal();
  });
}
