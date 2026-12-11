// Tema claro/escuro. Carregado no <head> (sem defer) para aplicar o tema antes da primeira pintura.
// Escuro é o padrão; a escolha fica salva neste aparelho.
(() => {
  const root = document.documentElement;
  const read = () => { try { return localStorage.getItem('theme'); } catch { return null; } };
  const apply = theme => {
    root.dataset.theme = theme === 'light' ? 'light' : 'dark';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = root.dataset.theme === 'light' ? '#f2f0f7' : '#141020';
  };
  apply(read());
  document.addEventListener('click', event => {
    if (!event.target.closest('[data-theme-toggle]')) return;
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    apply(next);
    try { localStorage.setItem('theme', next); } catch { /* sem armazenamento: vale só nesta visita */ }
  });
  document.addEventListener('DOMContentLoaded', () => apply(root.dataset.theme));
})();
