'use strict';

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const menuButton = document.querySelector('.menu-button');
const mobileNav = document.querySelector('#mobile-nav');

function closeMenu() {
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', 'Open navigation');
  mobileNav.hidden = true;
}

menuButton.addEventListener('click', () => {
  const isExpanded = menuButton.getAttribute('aria-expanded') === 'true';
  menuButton.setAttribute('aria-expanded', String(!isExpanded));
  menuButton.setAttribute('aria-label', isExpanded ? 'Open navigation' : 'Close navigation');
  mobileNav.hidden = isExpanded;
});

mobileNav.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeMenu();
});

const desktopQuery = window.matchMedia('(min-width: 701px)');
if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', event => {
  if (event.matches) closeMenu();
});
else desktopQuery.addListener(event => {
  if (event.matches) closeMenu();
});

const themeToggle = document.querySelector('#theme-toggle');
const workspace = document.querySelector('#workspace-demo');

themeToggle.addEventListener('click', () => {
  const isLight = workspace.classList.toggle('light');
  themeToggle.setAttribute('aria-pressed', String(isLight));
  themeToggle.setAttribute('aria-label', `Switch workspace demo to ${isLight ? 'dark' : 'light'} theme`);
});

const barsContainer = document.querySelector('#sort-bars');
const sortButton = document.querySelector('#sort-button');
const resetButton = document.querySelector('#reset-sort');
const sortStatus = document.querySelector('#sort-status');
const startingValues = [44, 77, 29, 91, 53, 19, 68, 38, 84, 59, 25, 72];
let values = [...startingValues];
let runId = 0;
let sorting = false;

const pause = milliseconds => reducedMotion
  ? Promise.resolve()
  : new Promise(resolve => setTimeout(resolve, milliseconds));

function renderBars(active = [], sortedCount = 0) {
  const fragment = document.createDocumentFragment();
  values.forEach((value, index) => {
    const bar = document.createElement('span');
    bar.className = 'bar';
    bar.style.height = `${value}%`;
    if (index < sortedCount) bar.classList.add('sorted');
    if (active.includes(index)) bar.classList.add('comparing');
    bar.setAttribute('aria-hidden', 'true');
    fragment.append(bar);
  });
  barsContainer.replaceChildren(fragment);
  barsContainer.setAttribute('aria-label', `Array values: ${values.join(', ')}`);
}

renderBars();

sortButton.addEventListener('click', async () => {
  if (sorting) return;
  sorting = true;
  sortButton.disabled = true;
  const currentRun = ++runId;
  sortStatus.textContent = 'Sorting…';

  for (let index = 0; index < values.length - 1; index++) {
    let minimum = index;
    for (let candidate = index + 1; candidate < values.length; candidate++) {
      if (currentRun !== runId) return;
      renderBars([minimum, candidate], index);
      await pause(45);
      if (currentRun !== runId) return;
      if (values[candidate] < values[minimum]) minimum = candidate;
    }
    [values[index], values[minimum]] = [values[minimum], values[index]];
    renderBars([], index + 1);
    await pause(80);
  }

  if (currentRun !== runId) return;
  renderBars([], values.length);
  sortStatus.textContent = 'Sorted ✓';
  sorting = false;
  sortButton.disabled = false;
});

resetButton.addEventListener('click', () => {
  runId++;
  sorting = false;
  values = [...startingValues];
  sortButton.disabled = false;
  sortStatus.textContent = 'Ready to run';
  renderBars();
});

const terminalForm = document.querySelector('#terminal-form');
const terminalInput = document.querySelector('#terminal-input');
const terminalOutput = document.querySelector('#terminal-output');
const terminalBody = document.querySelector('.terminal-body');
const commandHistory = [];
let historyIndex = 0;

const responses = {
  help: 'Available commands:\n  whoami    A quick introduction\n  projects  Browse five projects\n  stack     How this portfolio is built\n  contact   Where to find Albi\n  clear     Clear the terminal',
  whoami: 'Albi Kutleshi — Programmer.\nThis portfolio is a collection of web experiments and practical demos.',
  projects: '01  Command center — an illustrative dashboard with a working theme switch.\n02  Logic, visualized — an interactive selection-sort animation.\n03  MovieFlix — a React movie catalog using TMDB and Supabase; trailers are available when listed.\n04  Debt register — local-browser demo. Use fictional data only.\n05  Route planner — a map-based demo using the public OSRM service.',
  stack: 'This portfolio is built with HTML, CSS, and vanilla JavaScript.\nIts demos run in your browser; the route planner also requests public map and routing services.',
  contact: 'GitHub profile: https://github.com/albikutleshi\nUse the profile to explore the code or start a conversation.'
};

terminalForm.addEventListener('submit', event => {
  event.preventDefault();
  const entered = terminalInput.value.trim();
  if (!entered) {
    terminalInput.focus();
    return;
  }

  const command = entered.toLowerCase();
  commandHistory.push(entered);
  historyIndex = commandHistory.length;
  terminalInput.value = '';

  if (command === 'clear') {
    terminalOutput.replaceChildren();
    return;
  }

  const entry = document.createElement('div');
  entry.className = 'terminal-entry';
  const prompt = document.createElement('div');
  prompt.className = 'terminal-command';
  prompt.textContent = `❯ ${entered}`;
  const result = document.createElement('div');
  result.className = 'terminal-result';

  if (Object.hasOwn(responses, command)) {
    result.textContent = responses[command];
  } else {
    result.classList.add('error');
    result.textContent = `Command not found: ${entered}\nType help to see the available commands.`;
  }

  entry.append(prompt, result);
  terminalOutput.append(entry);
  while (terminalOutput.children.length > 24) terminalOutput.firstElementChild.remove();
  terminalBody.scrollTop = terminalBody.scrollHeight;
});

terminalInput.addEventListener('keydown', event => {
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    historyIndex = Math.max(0, historyIndex - 1);
    terminalInput.value = commandHistory[historyIndex] || '';
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    historyIndex = Math.min(commandHistory.length, historyIndex + 1);
    terminalInput.value = commandHistory[historyIndex] || '';
  }
});

document.querySelector('#year').textContent = String(new Date().getFullYear());
