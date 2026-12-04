/* FOTOLAB price page — подсветка раздела и поиск по прайсу. */
(() => {
  'use strict';

  /* ── Активный раздел в навигации ─────────────────────────────────────── */

  const tocLinks = [...document.querySelectorAll('.toc-list a')];
  const sections = tocLinks
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  if ('IntersectionObserver' in window && sections.length) {
    const byId = new Map(tocLinks.map((l) => [l.getAttribute('href').slice(1), l]));
    const visible = new Set();

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        });
        // Подсвечиваем первый раздел из тех, что сейчас в кадре.
        const current = sections.find((s) => visible.has(s.id));
        tocLinks.forEach((l) => l.classList.toggle('is-active', current && l === byId.get(current.id)));
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: 0 },
    );

    sections.forEach((s) => observer.observe(s));
  }

  /* ── Поиск по прайсу ─────────────────────────────────────────────────── */

  const form = document.getElementById('price-search');
  const input = document.getElementById('price-search-input');
  const toc = document.querySelector('.toc');
  const status = document.getElementById('search-status');
  const statusQuery = document.getElementById('search-query');
  const reset = document.getElementById('search-reset');

  if (!form || !input) return;

  /** Группы строк таблицы: строка с rowspan + её «хвост». */
  const collectGroups = (table) => {
    const rows = [...table.tBodies[0].rows];
    const groups = [];
    let i = 0;
    while (i < rows.length) {
      const cell = rows[i].querySelector('th[rowspan]');
      const span = cell ? Math.max(1, parseInt(cell.getAttribute('rowspan'), 10) || 1) : 1;
      groups.push({ rows: rows.slice(i, i + span), table });
      i += span;
    }
    return groups;
  };

  const groups = [...document.querySelectorAll('.price-table')].flatMap(collectGroups);
  const sectionEls = [...document.querySelectorAll('.price-section')];

  const empty = document.createElement('p');
  empty.className = 'search-empty';
  empty.hidden = true;
  empty.textContent = 'По вашему запросу ничего не нашлось. Попробуйте «C-41», «120» или «TIFF».';
  document.querySelector('.content')?.prepend(empty);

  const apply = (query) => {
    const q = query.trim().toLowerCase();
    const active = q.length > 0;

    toc?.classList.toggle('is-searching', active);
    if (status) status.hidden = !active;
    if (statusQuery) statusQuery.textContent = query.trim();

    let total = 0;
    for (const group of groups) {
      const haystack = group.rows.map((r) => r.textContent.toLowerCase()).join(' ');
      const match = !active || haystack.includes(q);
      group.rows.forEach((row) => {
        row.hidden = !match;
      });
      if (match && active) total += 1;
    }

    for (const section of sectionEls) {
      const hasVisible = [...section.querySelectorAll('.price-table tbody tr')].some((r) => !r.hidden);
      section.hidden = active && !hasVisible;
    }

    empty.hidden = !active || total > 0;
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    apply(input.value);
  });

  input.addEventListener('input', () => {
    // Пустое поле мгновенно возвращает полный прайс.
    if (input.value.trim() === '') apply('');
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      input.value = '';
      apply('');
      input.blur();
    }
  });

  reset?.addEventListener('click', () => {
    input.value = '';
    apply('');
    input.focus();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && document.activeElement !== input) {
      event.preventDefault();
      input.focus();
    }
  });

  const query = new URLSearchParams(window.location.search).get('q');
  if (query) {
    input.value = query;
    apply(query);
  }
})();
