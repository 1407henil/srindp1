(() => {
  'use strict';
  const data = window.UPR_DATA;
  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'sr-polymers-upr-quick-costing-v1';
  const rateGroups = [
    { title: 'Glycols', ids: ['PG', 'DEG', 'MEG'] },
    { title: 'Acids', ids: ['PA', 'MA'] },
    { title: 'Monomer / Recyclate', ids: ['STYRENE', 'PET'] },
    { title: 'Additives', ids: ['TPP', 'TBHQ', 'WEX', 'MTBHQ', 'WC', 'NEW1', 'NEW2'] }
  ];
  const rateLabels = {
    PG: 'PG · Propylene Glycol', DEG: 'DEG · Diethylene Glycol', MEG: 'MEG · Mono Ethylene Glycol',
    PA: 'PA · Phthalic Anhydride', MA: 'MA · Maleic Anhydride', STYRENE: 'Styrene', PET: 'PET · recycled flake',
    TPP: 'TPP', TBHQ: 'TBHQ', WEX: 'WEX', MTBHQ: 'MTBHQ', WC: 'WC', NEW1: 'New material 1', NEW2: 'New material 2'
  };
  const gradeOrder = data.sheets.map((sheet) => sheet.grade);
  const allRecipes = data.sheets.flatMap((sheet) => sheet.recipes);
  const sheetMap = new Map(data.sheets.map((sheet) => [sheet.grade, sheet]));
  let toastTimer;
  let storageOk = true;

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        rates: { ...data.rates, ...(saved.rates || {}) },
        edits: saved.edits || {},
        activeGrade: saved.activeGrade || '',
        activeRecipe: saved.activeRecipe || ''
      };
    } catch (_) {
      storageOk = false;
      return { rates: { ...data.rates }, edits: {}, activeGrade: '', activeRecipe: '' };
    }
  }
  let state = loadState();
  let selectedGrade = state.activeGrade && sheetMap.has(state.activeGrade) ? state.activeGrade : 'Batch';
  let selectedRecipeId = state.activeRecipe && allRecipes.some((recipe) => recipe.id === state.activeRecipe)
    ? state.activeRecipe
    : (sheetMap.get(selectedGrade)?.recipes[0]?.id || allRecipes[0]?.id);

  function persist() {
    try {
      state.activeGrade = selectedGrade;
      state.activeRecipe = selectedRecipeId;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      storageOk = true;
      $('saveStatus').textContent = 'Saved on this device';
    } catch (_) {
      storageOk = false;
      $('saveStatus').textContent = 'Session only';
    }
  }
  function formatMoney(value, digits = 2) {
    if (!Number.isFinite(value)) return '—';
    return '₹' + value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function formatQty(value) {
    if (!Number.isFinite(value)) return '—';
    return value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  function num(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  function currentRecipe() {
    return allRecipes.find((recipe) => recipe.id === selectedRecipeId) || allRecipes[0];
  }
  function recipeQuantities(recipe) {
    const stored = state.edits[recipe.id];
    return recipe.items.map((item, index) => stored && Object.prototype.hasOwnProperty.call(stored, index) ? num(stored[index]) : num(item.qty));
  }
  function calculate(recipe) {
    if (!recipe) return { charge: 0, totalQty: 0, water: 0, yieldKg: 0, costPerKg: null, ratio: null, intensity: null, quantities: [] };
    const quantities = recipeQuantities(recipe);
    let charge = 0;
    let totalQty = 0;
    const amountById = {};
    recipe.items.forEach((item, index) => {
      const qty = quantities[index];
      const rate = num(state.rates[item.id]);
      charge += qty * rate;
      totalQty += qty;
      amountById[item.id] = (amountById[item.id] || 0) + qty;
    });
    const mw = data.molecularWeights;
    const water = ((amountById.PA || 0) / mw.PA + (amountById.MA || 0) / mw.MA) * mw.WATER;
    const yieldKg = totalQty - water;
    const acidEquiv = (amountById.PA || 0) / mw.PA + (amountById.MA || 0) / mw.MA;
    const glycolEquiv = (amountById.PG || 0) / mw.PG + (amountById.DEG || 0) / mw.DEG + (amountById.MEG || 0) / mw.MEG;
    const ratio = acidEquiv > 0 ? glycolEquiv / acidEquiv : null;
    const costPerKg = yieldKg > 0 ? charge / yieldKg + num(state.rates.EXPENSE) : null;
    const intensity = yieldKg > 0 ? totalQty / yieldKg : null;
    return { charge, totalQty, water, yieldKg, costPerKg, ratio, intensity, quantities };
  }
  function showToast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
  }
  function renderGradeOptions() {
    const select = $('gradeSelect');
    select.replaceChildren();
    gradeOrder.forEach((grade) => {
      const option = document.createElement('option');
      option.value = grade;
      option.textContent = grade;
      select.append(option);
    });
    select.value = selectedGrade;
  }
  function renderRecipeOptions() {
    const select = $('recipeSelect');
    select.replaceChildren();
    const recipes = sheetMap.get(selectedGrade)?.recipes || [];
    recipes.forEach((recipe, index) => {
      const option = document.createElement('option');
      option.value = recipe.id;
      option.textContent = 'Recipe ' + String(index + 1).padStart(2, '0') + ' · ' + (recipe.name.trim() || selectedGrade);
      select.append(option);
    });
    if (!recipes.some((recipe) => recipe.id === selectedRecipeId)) selectedRecipeId = recipes[0]?.id;
    select.value = selectedRecipeId;
  }
  function ingredientLabel(item) {
    if (item.id === 'NEW1' || item.id === 'NEW2') return item.label;
    if (item.label.toLowerCase().includes('phthalic')) return 'PA · Phthalic';
    if (item.label.toLowerCase().includes('maleic')) return 'MA · Maleic';
    return item.label;
  }
  function renderIngredients() {
    const list = $('ingredientList');
    const recipe = currentRecipe();
    list.replaceChildren();
    if (!recipe) return;
    const quantities = recipeQuantities(recipe);
    recipe.items.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'ingredient-row';
      const nameBlock = document.createElement('div');
      const name = document.createElement('span');
      name.className = 'ingredient-name';
      name.textContent = ingredientLabel(item);
      const rate = document.createElement('span');
      rate.className = 'ingredient-rate';
      rate.textContent = formatMoney(num(state.rates[item.id])) + ' / kg';
      nameBlock.append(name, rate);
      const input = document.createElement('input');
      input.className = 'qty-control';
      input.type = 'number';
      input.inputMode = 'decimal';
      input.min = '0';
      input.step = 'any';
      input.setAttribute('aria-label', ingredientLabel(item) + ' quantity in kilograms');
      input.value = String(quantities[index]);
      input.dataset.index = String(index);
      const total = document.createElement('div');
      total.className = 'line-total';
      total.innerHTML = '<span>Line cost</span><strong></strong>';
      total.querySelector('strong').textContent = formatMoney(num(input.value) * num(state.rates[item.id]));
      row.append(nameBlock, input, total);
      list.append(row);
      input.addEventListener('input', () => {
        const current = currentRecipe();
        const idx = Number(input.dataset.index);
        if (!state.edits[current.id]) state.edits[current.id] = {};
        state.edits[current.id][idx] = input.value === '' ? 0 : num(input.value);
        persist();
        updateResults();
        total.querySelector('strong').textContent = formatMoney(num(input.value) * num(state.rates[item.id]));
      });
    });
  }
  function updateResults() {
    const result = calculate(currentRecipe());
    $('finalCost').textContent = result.costPerKg === null ? '—' : formatMoney(result.costPerKg);
    $('yieldValue').textContent = result.yieldKg > 0 ? formatQty(result.yieldKg) + ' kg' : '—';
    $('chargeValue').textContent = formatMoney(result.charge);
    const note = $('ratioNote');
    if (result.ratio === null) {
      $('ratioValue').textContent = '—';
      note.textContent = 'Add PA or MA quantity to calculate the ratio.';
      note.classList.add('warn');
    } else {
      $('ratioValue').textContent = result.ratio.toFixed(3);
      const inRange = result.ratio >= 1 && result.ratio <= 1.1;
      note.textContent = inRange ? 'Ratio in workbook range' : 'Check ratio · workbook range is 1.000–1.100';
      note.classList.toggle('warn', !inRange);
    }
  }
  function renderRates() {
    const list = $('rateList');
    list.replaceChildren();
    rateGroups.forEach((group) => {
      const section = document.createElement('section');
      section.className = 'rate-group';
      const heading = document.createElement('h3');
      heading.textContent = group.title;
      section.append(heading);
      group.ids.forEach((id) => {
        const row = document.createElement('label');
        row.className = 'rate-row';
        const title = document.createElement('span');
        title.textContent = rateLabels[id];
        const input = document.createElement('input');
        input.type = 'number';
        input.inputMode = 'decimal';
        input.min = '0';
        input.step = 'any';
        input.value = String(num(state.rates[id]));
        input.setAttribute('aria-label', rateLabels[id] + ' price per kilogram');
        input.addEventListener('input', () => {
          state.rates[id] = input.value === '' ? 0 : num(input.value);
          persist();
          updateResults();
          renderIngredients();
        });
        row.append(title, input);
        section.append(row);
      });
      list.append(section);
    });
    $('expenseRate').value = String(num(state.rates.EXPENSE));
  }
  function copySummary() {
    const recipe = currentRecipe();
    const result = calculate(recipe);
    const lines = [
      'SR Polymers · ' + recipe.grade,
      'Recipe: ' + recipe.name.trim(),
      'Final cost: ' + (result.costPerKg === null ? '—' : formatMoney(result.costPerKg) + ' / kg'),
      'Batch charge: ' + formatMoney(result.charge),
      'Yield: ' + (result.yieldKg > 0 ? formatQty(result.yieldKg) + ' kg' : '—'),
      'Glycol : diacid: ' + (result.ratio === null ? '—' : result.ratio.toFixed(3))
    ];
    recipe.items.forEach((item, index) => {
      const qty = result.quantities[index];
      if (qty > 0) lines.push(ingredientLabel(item) + ': ' + formatQty(qty) + ' kg');
    });
    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Costing copied')).catch(() => fallbackCopy(text));
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    try { document.execCommand('copy'); showToast('Costing copied'); }
    catch (_) { showToast('Could not copy this costing'); }
    area.remove();
  }
  function setView(viewId) {
    $('costView').classList.toggle('hidden', viewId !== 'costView');
    $('ratesView').classList.toggle('hidden', viewId !== 'ratesView');
    document.querySelectorAll('.nav-button').forEach((button) => {
      const active = button.dataset.view === viewId;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    if (viewId === 'ratesView') renderRates();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  renderGradeOptions();
  renderRecipeOptions();
  renderIngredients();
  updateResults();
  persist();

  $('gradeSelect').addEventListener('change', (event) => {
    selectedGrade = event.target.value;
    selectedRecipeId = sheetMap.get(selectedGrade)?.recipes[0]?.id;
    renderRecipeOptions();
    renderIngredients();
    updateResults();
    persist();
  });
  $('recipeSelect').addEventListener('change', (event) => {
    selectedRecipeId = event.target.value;
    renderIngredients();
    updateResults();
    persist();
  });
  $('copyButton').addEventListener('click', copySummary);
  $('resetButton').addEventListener('click', () => {
    const recipe = currentRecipe();
    if (!recipe || !window.confirm('Restore this recipe’s original workbook quantities?')) return;
    delete state.edits[recipe.id];
    persist();
    renderIngredients();
    updateResults();
    showToast('Workbook quantities restored');
  });
  $('expenseRate').addEventListener('input', (event) => {
    state.rates.EXPENSE = event.target.value === '' ? 0 : num(event.target.value);
    persist();
    updateResults();
  });
  $('resetRatesButton').addEventListener('click', () => {
    if (!window.confirm('Restore all material rates from the workbook?')) return;
    state.rates = { ...data.rates };
    persist();
    renderRates();
    renderIngredients();
    updateResults();
    showToast('Workbook rates restored');
  });
  document.querySelectorAll('.nav-button').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
  }
})();
