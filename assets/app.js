import { labels, validateProgress, mergeRatings, loadProgress, saveProgress, exportProgress, subscribeProgress } from './progress.js';

const chapterUrl = new URL('../data/chapter-01.json', import.meta.url);
const root = new URL('../', import.meta.url);
const app = document.querySelector('#app');
const status = document.querySelector('#status');
let chapter;
let ratings = {};
let session = null;
let storageProblem = false;
const typeLabels = { theory: 'Теория', case: 'Судебная практика' };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function announce(message, error = false) {
  status.textContent = message;
  status.classList.toggle('error', error);
}

function readSaved() {
  try {
    ratings = mergeRatings(ratings, loadProgress());
  } catch {
    storageProblem = true;
    announce('Не удалось прочитать сохранения браузера. Оценки доступны в этой вкладке. Используй «Скачать прогресс».', true);
  }
}

function persist() {
  try {
    // Read just before writing to include ratings saved by another tab.
    ratings = mergeRatings(loadProgress(), ratings);
    saveProgress(ratings);
    storageProblem = false;
  } catch {
    storageProblem = true;
    announce('Браузер не сохранил оценки. Скачай прогресс до закрытия вкладки.', true);
  }
}

function source(question) {
  const pages = question.pages.replace(/(^|;\s*)(\d+)(?:–(\d+))?/g, (match, prefix, first, last) => prefix + (Number(first) + 1) + (last ? '–' + (Number(last) + 1) : ''));
  return `Савельев, гл. 1, § ${question.section}, с. ${escapeHtml(question.pages)} · PDF ${escapeHtml(pages)}`;
}

function filters() {
  return `<div class="filters"><label>Тип вопросов<select id="type"><option value="all">Все</option><option value="theory">Теория</option><option value="case">Судебная практика</option></select></label>
    <label>Параграф<select id="section"><option value="all">Все параграфы</option>${chapter.sections.map(section => `<option value="${section.id}">§ ${section.id}. ${escapeHtml(section.title)}</option>`).join('')}</select></label></div>`;
}

function selectedQuestions() {
  const type = document.querySelector('#type').value;
  const section = document.querySelector('#section').value;
  return chapter.questions.filter(question => (type === 'all' || question.type === type) &&
    (section === 'all' || question.section === Number(section)));
}

function summary(items) {
  const counts = Object.keys(labels).map(rating => `${labels[rating]} · ${items.filter(question => ratings[question.id]?.rating === rating).length}`);
  return `<p class="muted">${counts.join(' &nbsp; / &nbsp; ')}</p>`;
}

function renderHome() {
  app.innerHTML = `<section class="panel"><h1>Главы книги</h1><p class="intro">А. И. Савельев · 3-е издание · 2020</p>
    <p>Выбери главу для чтения вопросов или перейди к тренировке.</p>
    <a class="chapter-link" href="${new URL('chapters/chapter-01.html', root)}"><span>Глава 1</span><strong>${escapeHtml(chapter.title)}</strong><small>${chapter.questions.length} вопросов · с. 21–83</small></a>
    <a class="button primary" href="${new URL('trainer.html', root)}">Открыть тренажер</a>
    <p class="muted">Для проверки подготовлена глава 1. Остальные главы добавим после проверки.</p></section>`;
}

function renderChapter() {
  app.innerHTML = `<h1>Глава 1. ${escapeHtml(chapter.title)}</h1><p class="intro">Ответь своими словами и раскрой образец для сверки.</p>
    <nav class="paragraphs" aria-label="Параграфы">${chapter.sections.map(section => `<a href="#paragraph-${section.id}">§ ${section.id}. ${escapeHtml(section.title)}</a>`).join('')}</nav>
    <a class="button primary" href="${new URL('trainer.html?chapter=1', root)}">Тренировать главу</a>
    ${chapter.sections.map(section => `<section class="panel" id="paragraph-${section.id}"><h2>§ ${section.id}. ${escapeHtml(section.title)}</h2><ol class="questions">${chapter.questions.filter(question => question.section === section.id).map(question => `<li id="${question.id}"><span class="tag">${typeLabels[question.type]}</span><h3>${escapeHtml(question.prompt)}</h3><details><summary>Показать образец ответа</summary><p>${escapeHtml(question.answer)}</p><p class="source">${source(question)}</p></details></li>`).join('')}</ol></section>`).join('')}`;
}

function renderMenu() {
  session = null;
  app.innerHTML = `<section class="panel"><h1 tabindex="-1" id="heading">Тренажер</h1><p class="intro">Ответь вслух или про себя, сверь образец и оцени, что вспомнил.</p>
    ${filters()}<div class="choices"><button id="all" class="choice"><strong>Тренировать все вопросы</strong><span class="muted">Все подготовленные главы</span></button>
    <button id="chapter" class="choice"><strong>Глава 1. ${escapeHtml(chapter.title)}</strong><span class="muted">${chapter.questions.length} вопросов</span></button>
    <button id="repeat" class="choice"><strong>На повторение</strong><span class="muted">Частичные ответы и пропуски</span></button></div><div id="counts">${summary(chapter.questions)}</div><p id="empty" role="status"></p></section>`;
  const update = () => {
    const items = selectedQuestions();
    document.querySelector('#counts').innerHTML = summary(items);
    document.querySelector('#repeat').disabled = !items.some(question => ['partial', 'missed'].includes(ratings[question.id]?.rating));
    document.querySelector('#all').disabled = !items.length;
    document.querySelector('#chapter').disabled = !items.length;
    document.querySelector('#empty').textContent = items.length ? '' : 'По этим условиям вопросов пока нет.';
  };
  document.querySelector('#type').addEventListener('change', update);
  document.querySelector('#section').addEventListener('change', update);
  document.querySelector('#all').addEventListener('click', () => start(selectedQuestions()));
  document.querySelector('#chapter').addEventListener('click', () => start(selectedQuestions()));
  document.querySelector('#repeat').addEventListener('click', () => start(selectedQuestions().filter(question => ['partial', 'missed'].includes(ratings[question.id]?.rating))));
  update();
}

function start(items) {
  if (!items.length) return;
  const questions = [...items];
  for (let index = questions.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [questions[index], questions[other]] = [questions[other], questions[index]];
  }
  session = { questions, index: 0, ratings: [] };
  renderCard();
}

function renderCard() {
  const question = session.questions[session.index];
  app.innerHTML = `<article class="panel card"><div class="topline"><p>Вопрос ${session.index + 1} из ${session.questions.length}</p><button id="menu" class="secondary">К выбору вопросов</button></div>
    <progress value="${session.index}" max="${session.questions.length}" aria-label="Пройдено вопросов"></progress>
    <p class="tag">Глава 1 · § ${question.section} · ${typeLabels[question.type]}</p><h1 id="question" tabindex="-1">${escapeHtml(question.prompt)}</h1>
    <button id="reveal" class="primary">Сверить ответ</button><div id="answer" hidden><section class="answer"><h2 tabindex="-1" id="model">Образец ответа</h2><p>${escapeHtml(question.answer)}</p><p class="source">${source(question)}</p></section>
    <p>Что удалось вспомнить?</p><div class="actions">${Object.entries(labels).map(([value, label]) => `<button class="rating ${value === 'full' ? 'primary' : 'secondary'}" data-rating="${value}">${label}</button>`).join('')}</div></div></article>`;
  document.querySelector('#menu').addEventListener('click', renderMenu);
  document.querySelector('#reveal').addEventListener('click', event => {
    event.currentTarget.hidden = true;
    document.querySelector('#answer').hidden = false;
    document.querySelector('#model').focus({ preventScroll: true });
  });
  for (const button of document.querySelectorAll('[data-rating]')) {
    button.addEventListener('click', () => rate(button.dataset.rating), { once: true });
  }
  document.querySelector('#question').focus({ preventScroll: true });
  app.scrollIntoView({ block: 'start', behavior: 'instant' });
}

function rate(rating) {
  const question = session.questions[session.index];
  readSaved();
  ratings[question.id] = { rating, updatedAt: Math.max(Date.now(), (ratings[question.id]?.updatedAt || 0) + 1) };
  persist();
  session.ratings.push(rating);
  session.index++;
  if (!storageProblem) announce('Оценка сохранена на этом устройстве.');
  if (session.index < session.questions.length) renderCard();
  else renderResults();
}

function renderResults() {
  const current = session;
  const repeat = current.questions.filter((question, index) => current.ratings[index] !== 'full');
  app.innerHTML = `<section class="panel"><h1 id="result" tabindex="-1">Тренировка завершена</h1><p>${current.questions.length} вопросов</p><ul class="results">${Object.entries(labels).map(([value, label]) => `<li>${label}<strong>${current.ratings.filter(rating => rating === value).length}</strong></li>`).join('')}</ul>
    <div class="actions"><button id="menu" class="primary">К выбору вопросов</button><button id="retry" class="secondary" ${repeat.length ? '' : 'disabled'}>Повторить сложные вопросы</button></div></section>`;
  document.querySelector('#menu').addEventListener('click', renderMenu);
  document.querySelector('#retry').addEventListener('click', () => start(repeat));
  document.querySelector('#result').focus();
}

function setupTransfer() {
  document.querySelector('#export').addEventListener('click', () => {
    readSaved();
    const blob = new Blob([exportProgress(ratings)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `arpine-progress-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('Файл прогресса подготовлен для скачивания.');
  });
  document.querySelector('#import').addEventListener('change', async event => {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 2000000) throw new Error('Файл слишком большой. Выбери файл прогресса до 2 МБ.');
      const incoming = validateProgress(JSON.parse(await file.text()));
      readSaved();
      ratings = mergeRatings(ratings, incoming);
      persist();
      if (!storageProblem) announce(`Прогресс объединён. Всего сохранено оценок — ${Object.keys(ratings).length}.`);
      if (document.body.dataset.page === 'trainer' && !session) renderMenu();
    } catch (error) {
      announce(error instanceof SyntaxError ? 'Не удалось прочитать JSON. Выбери файл, скачанный из тренажера.' : error.message, true);
    } finally {
      input.value = '';
    }
  });
}

async function init() {
  setupTransfer();
  readSaved();
  const response = await fetch(chapterUrl);
  if (!response.ok) throw new Error('Не удалось загрузить вопросы. Обнови страницу или попробуй позже.');
  chapter = await response.json();
  const renderers = { home: renderHome, chapter: renderChapter, trainer: renderMenu };
  renderers[document.body.dataset.page]();
  subscribeProgress(() => {
    readSaved();
    if (document.body.dataset.page === 'trainer' && !session) renderMenu();
  });
}

init().catch(error => {
  app.textContent = 'Страница временно недоступна. Попробуй обновить её.';
  announce(error.message, true);
});
