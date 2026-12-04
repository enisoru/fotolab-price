(() => {
  'use strict';

  const toc = document.querySelector('.toc');
  const links = [...toc.querySelectorAll('.toc-list a')];
  const sections = links.map((link) => document.querySelector(link.hash));

  if ('IntersectionObserver' in window) {
    const visible = new Set();
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
      }
      const current = sections.find((section) => visible.has(section));
      links.forEach((link, index) => {
        if (sections[index] === current) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    }, { rootMargin: '-30% 0px -55% 0px' });
    sections.forEach((section) => observer.observe(section));
  }

  function openLinkedDetails() {
    if (location.hash === '#push-pull') document.getElementById('push-pull').open = true;
  }
  window.addEventListener('hashchange', openLinkedDetails);
  document.querySelector('a[href="#push-pull"]').addEventListener('click', () => {
    document.getElementById('push-pull').open = true;
  });
  openLinkedDetails();

  const form = document.getElementById('price-search');
  const input = document.getElementById('price-search-input');
  const status = document.getElementById('search-status');
  const statusQuery = document.getElementById('search-query');
  const reset = document.getElementById('search-reset');
  const empty = document.getElementById('search-empty');
  const details = [...document.querySelectorAll('.price-details')];
  const normalize = (text) => text.toLowerCase().replaceAll('ё', 'е').replaceAll('×', 'x');
  const tables = [...document.querySelectorAll('[data-price-table]')].map((element) => {
    const label = element.querySelector('caption').textContent;
    const rows = [...element.querySelectorAll('tbody tr')].map((row) => ({
      row,
      text: normalize([label, row.textContent, row.dataset.searchTerms].join(' ')),
    }));
    return { element, rows };
  });
  let savedDetails;

  function apply(query) {
    const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
    const active = terms.length > 0;
    if (active && !savedDetails) savedDetails = new Map(details.map((item) => [item, item.open]));

    toc.classList.toggle('is-searching', active);
    status.hidden = !active;
    statusQuery.textContent = query.trim();

    for (const { element, rows } of tables) {
      for (const { row, text } of rows) row.hidden = !terms.every((term) => text.includes(term));
      element.hidden = rows.every(({ row }) => row.hidden);
    }
    for (const item of details) {
      item.hidden = active && !item.querySelector('[data-price-table]:not([hidden])');
      if (savedDetails) item.open = active ? !item.hidden : savedDetails.get(item);
    }
    for (const section of sections) {
      section.hidden = active && !section.querySelector('[data-price-table]:not([hidden])');
    }
    empty.hidden = !active || sections.some((section) => !section.hidden);
    if (!active) savedDetails = undefined;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    apply(input.value);
    if (input.value.trim()) toc.scrollIntoView({ block: 'start' });
  });
  input.addEventListener('input', () => {
    if (!input.value.trim()) apply('');
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      input.value = '';
      apply('');
    }
  });
  reset.addEventListener('click', () => {
    input.value = '';
    apply('');
    input.focus();
  });

  const query = new URLSearchParams(location.search).get('q');
  if (query) {
    input.value = query;
    apply(query);
  }
})();
