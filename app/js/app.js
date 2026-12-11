
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
} from '../config.js';

// --------------------------------------------------
// CONFIGURACIÓN
// --------------------------------------------------

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

const currencyFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR'
});

const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC'
});

const statusLabels = {
  ordered: 'Pedido realizado',
  processing: 'En preparación',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado'
};

const ADMIN_USER_ID = 'ac78c71a-4a91-46cf-9fc2-56f8ff71a6f6';

// --------------------------------------------------
// ELEMENTOS DEL DOM
// --------------------------------------------------

const authSection = document.getElementById('auth-section');
const appSection = document.getElementById('app-section');

const loginForm = document.getElementById('login-form');
const loginButton = document.getElementById('login-button');
const authMessage = document.getElementById('auth-message');

const userEmail = document.getElementById('user-email');
const logoutButton = document.getElementById('logout-button');

const showOrdersButton = document.getElementById('show-orders-button');
const showCreateButton = document.getElementById('show-create-button');

const ordersView = document.getElementById('orders-view');
const createOrderView = document.getElementById('create-order-view');

const orderForm = document.getElementById('order-form');
const orderFormTitle = document.getElementById('order-form-title');
const saveOrderButton = document.getElementById('save-order-button');
const resetFormButton = document.getElementById('reset-form-button');
const cancelEditButton = document.getElementById('cancel-edit-button');
const formMessage = document.getElementById('form-message');

const setsContainer = document.getElementById('sets-container');
const addSetButton = document.getElementById('add-set-button');

const ordersList = document.getElementById('orders-list');
const refreshButton = document.getElementById('refresh-button');
const orderMessage = document.getElementById('order-message');

// --------------------------------------------------
// ESTADO DE LA APLICACIÓN
// --------------------------------------------------

let ordersCache = [];
let editingOrderId = null;
let canManageOrders = false;

// Control del estado de autenticación.
// Evita reiniciar la vista cuando Supabase renueva la sesión.
let authInitialized = false;
let authenticatedUserId = null;

// --------------------------------------------------
// CONFIRMACIÓN PROPIA DE HOLOTRACKER
// --------------------------------------------------

function confirmInApp({
  title = 'Confirmar acción',
  message = '¿Quieres continuar?',
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  danger = false
} = {}) {
  return new Promise((resolve) => {
    const overlay = createElement('div', 'confirmation-overlay');
    overlay.setAttribute('role', 'presentation');

    const dialog = createElement('section', 'confirmation-dialog');
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'confirmation-title');
    dialog.setAttribute('aria-describedby', 'confirmation-message');

    const heading = createElement('h2', '', title);
    heading.id = 'confirmation-title';

    const description = createElement('p', '', message);
    description.id = 'confirmation-message';

    const actions = createElement('div', 'confirmation-actions');

    const cancelButton = createElement(
      'button',
      'button button-secondary',
      cancelText
    );

    cancelButton.type = 'button';

    const confirmButton = createElement(
      'button',
      danger ? 'button button-danger' : 'button button-primary',
      confirmText
    );

    confirmButton.type = 'button';

    actions.append(cancelButton, confirmButton);
    dialog.append(heading, description, actions);
    overlay.appendChild(dialog);

    function close(result) {
      document.removeEventListener('keydown', handleKeydown);
      overlay.remove();
      resolve(result);
    }

    function handleKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
      }

      if (event.key === 'Tab') {
        event.preventDefault();

        if (document.activeElement === cancelButton) {
          confirmButton.focus();
        } else {
          cancelButton.focus();
        }
      }
    }

    cancelButton.addEventListener('click', () => close(false));
    confirmButton.addEventListener('click', () => close(true));

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) {
        close(false);
      }
    });

    document.addEventListener('keydown', handleKeydown);

    document.body.appendChild(overlay);
    confirmButton.focus();
  });
}

// --------------------------------------------------
// NAVEGACIÓN ENTRE VISTAS
// --------------------------------------------------

function showView(view) {
  const showingOrders = view === 'orders' || !canManageOrders;

  ordersView.classList.toggle('hidden', !showingOrders);
  createOrderView.classList.toggle('hidden', showingOrders);

  showOrdersButton.classList.toggle('active', showingOrders);
  showCreateButton.classList.toggle('active', !showingOrders);

  showOrdersButton.setAttribute('aria-pressed', String(showingOrders));
  showCreateButton.setAttribute('aria-pressed', String(!showingOrders));

  if (showingOrders) {
    setMessage(formMessage);
  } else {
    setMessage(orderMessage);
  }
}

showOrdersButton.addEventListener('click', async () => {
  if (editingOrderId !== null) {
    const confirmed = await confirmInApp({
      title: 'Salir de la edición',
      message: 'Estás editando un pedido. ¿Quieres salir sin guardar los cambios?',
      confirmText: 'Salir sin guardar',
      cancelText: 'Seguir editando',
      danger: true
    });

    if (!confirmed) {
      return;
    }

    resetOrderForm();
  }

  showView('orders');
});

showCreateButton.addEventListener('click', () => {
  // Cambiar a la vista de creación no debe reiniciar el formulario.
  // Así se conserva cualquier pedido que se esté preparando.
  showView('create');
});

// --------------------------------------------------
// UTILIDADES
// --------------------------------------------------

function setMessage(element, message = '', type = '') {
  element.textContent = message;
  element.className = 'message';

  if (type) {
    element.classList.add(type);
  }
}

function setLoading(button, loading, loadingText = 'Procesando...') {
  if (loading) {
    button.dataset.originalText = button.textContent;
    button.textContent = loadingText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
  }
}

function createElement(tag, className = '', text = '') {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  element.textContent = text;

  return element;
}

function formatCurrency(value) {
  return currencyFormatter.format(Number(value) || 0);
}

function formatDate(value) {
  if (!value) {
    return 'No indicada';
  }

  const date = new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(date.getTime())) {
    return 'Fecha no válida';
  }

  return dateFormatter.format(date);
}

function getStatusLabel(status) {
  return statusLabels[status] || status;
}

function getTodayDate() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

// --------------------------------------------------
// CÁLCULOS ECONÓMICOS
// --------------------------------------------------

function calculateOrder(order) {
  let userSubtotal = 0;
  let friendSubtotal = 0;

  for (const set of order.sets || []) {
    for (const item of set.elementos || []) {
      const lineTotal = Number(item.quantity) * Number(item.unit_price);

      if (item.is_for_friend) {
        friendSubtotal += lineTotal;
      } else {
        userSubtotal += lineTotal;
      }
    }
  }

  const subtotal = userSubtotal + friendSubtotal;
  const shipping = Number(order.shipping_cost) || 0;

  let userShipping = 0;
  let friendShipping = 0;

  if (subtotal > 0) {
    const shippingCents = Math.round(shipping * 100);
    const userSubtotalCents = Math.round(userSubtotal * 100);
    const subtotalCents = Math.round(subtotal * 100);

    userShipping = Math.round(
      shippingCents * userSubtotalCents / subtotalCents
    ) / 100;

    friendShipping = Math.round(
      (shippingCents / 100 - userShipping) * 100
    ) / 100;
  } else {
    userShipping = shipping;
  }

  return {
    userSubtotal,
    friendSubtotal,
    subtotal,
    shipping,
    total: subtotal + shipping,
    userShipping,
    friendShipping,
    userTotal: userSubtotal + userShipping,
    friendTotal: friendSubtotal + friendShipping
  };
}

// --------------------------------------------------
// FORMULARIO: CREAR SETS Y ELEMENTOS
// --------------------------------------------------

function createFormField(labelText, input) {
  const wrapper = createElement('div', 'form-field');
  const label = createElement('label', '', labelText);

  label.htmlFor = input.id;

  wrapper.append(label, input);

  return wrapper;
}

function createInput(type, placeholder, options = {}) {
  const input = document.createElement('input');

  input.type = type;
  input.placeholder = placeholder;

  if (options.min !== undefined) {
    input.min = options.min;
  }

  if (options.step !== undefined) {
    input.step = options.step;
  }

  if (options.value !== undefined) {
    input.value = options.value;
  }

  if (options.required) {
    input.required = true;
  }

  return input;
}

function createSetCard(setData = null) {
  // Al crear un set nuevo, plegamos los anteriores.
  setsContainer.querySelectorAll('[data-set]').forEach((existingCard) => {
    existingCard.classList.add('is-collapsed');

    const existingToggle = existingCard.querySelector('[data-toggle-set]');

    if (existingToggle) {
      existingToggle.setAttribute('aria-expanded', 'false');
    }
  });

  const setCount = setsContainer.children.length + 1;

  const card = createElement('section', 'set-form-card');
  card.dataset.set = '';

  // Cabecera del set.
  const header = createElement('div', 'set-form-header');

  const collapseButton = createElement(
    'button',
    'set-collapse-button',
    ''
  );

  collapseButton.type = 'button';
  collapseButton.dataset.toggleSet = '';
  collapseButton.setAttribute('aria-expanded', 'true');

  const icon = createElement('span', 'set-collapse-icon', '›');

  const title = createElement('h4', '', `Set ${setCount}`);

  collapseButton.append(icon, title);

  const removeButton = createElement(
    'button',
    'button button-danger',
    'Eliminar set'
  );

  removeButton.type = 'button';
  removeButton.dataset.removeSet = '';

  header.append(collapseButton, removeButton);

  // Contenido plegable.
  const content = createElement('div', 'set-form-content');

  const fields = createElement('div', 'set-fields');

  const nameInput = createInput('text', 'Nombre del set', {
    required: true
  });

  nameInput.dataset.setName = '';
  nameInput.value = setData?.name || '';

  const urlInput = createInput('url', 'https://...');
  urlInput.dataset.setUrl = '';
  urlInput.value = setData?.url || '';

  fields.append(
    createFormField('Nombre del set *', nameInput),
    createFormField('Enlace del set', urlInput)
  );

  const elementsSection = createElement('div', 'elements-form-section');
  const elementsHeading = createElement('div', 'elements-form-heading');
  const elementsTitle = createElement('h5', '', 'Elementos');

  const addElementButton = createElement(
    'button',
    'button button-secondary',
    '+ Añadir elemento'
  );

  addElementButton.type = 'button';
  addElementButton.dataset.addElement = '';

  elementsHeading.append(elementsTitle, addElementButton);

  const elementsList = createElement('div', 'elements-form-list');
  elementsList.dataset.elements = '';

  elementsSection.append(elementsHeading, elementsList);

  content.append(fields, elementsSection);
  card.append(header, content);

  setsContainer.appendChild(card);

  if (setData?.elementos?.length) {
    setData.elementos.forEach((item) => {
      createElementRow(elementsList, item);
    });
  } else {
    createElementRow(elementsList);
  }

  updateSetTitles();
  updateFormSummary();
}

function createElementRow(container, itemData = null) {
  const row = createElement('div', 'element-form-row');
  row.dataset.element = '';

  const nameInput = createInput('text', 'Nombre del elemento', {
    required: true
  });

  nameInput.dataset.elementName = '';
  nameInput.value = itemData?.name || '';

  const quantityInput = createInput('number', '1', {
    min: '1',
    step: '1',
    value: itemData?.quantity ?? '1',
    required: true
  });

  quantityInput.dataset.quantity = '';

  const priceInput = createInput('number', '0,00', {
    min: '0',
    step: '0.01',
    value: itemData?.unit_price ?? '0',
    required: true
  });

  priceInput.dataset.unitPrice = '';

  const ownerSelect = document.createElement('select');
  ownerSelect.dataset.owner = '';

  const userOption = document.createElement('option');
  userOption.value = 'false';
  userOption.textContent = 'Para ti';

  const friendOption = document.createElement('option');
  friendOption.value = 'true';
  friendOption.textContent = 'Para tu colega';

  ownerSelect.append(userOption, friendOption);
  ownerSelect.value = itemData?.is_for_friend ? 'true' : 'false';

  const removeButton = createElement(
    'button',
    'button button-danger',
    'Quitar'
  );

  removeButton.type = 'button';
  removeButton.dataset.removeElement = '';

  const nameField = createFormField('Elemento *', nameInput);
  const quantityField = createFormField('Unidades', quantityInput);
  const priceField = createFormField('Precio (€)', priceInput);
  const ownerField = createFormField('Destinatario', ownerSelect);

  const total = createElement(
    'span',
    'element-line-total',
    'Importe: 0,00 €'
  );

  total.dataset.lineTotal = '';

  row.append(
    nameField,
    quantityField,
    priceField,
    ownerField,
    removeButton,
    total
  );

  container.appendChild(row);
}

// --------------------------------------------------
// FORMULARIO: EVENTOS DINÁMICOS
// --------------------------------------------------

addSetButton.addEventListener('click', () => {
  createSetCard();

  const newSet = setsContainer.lastElementChild;

  newSet.scrollIntoView({
    behavior: 'smooth',
    block: 'center'
  });

  newSet.querySelector('[data-set-name]').focus({
    preventScroll: true
  });
});

setsContainer.addEventListener('click', (event) => {
  const toggleSetButton = event.target.closest('[data-toggle-set]');

  if (toggleSetButton) {
    const setCard = toggleSetButton.closest('[data-set]');
    const isCollapsed = setCard.classList.toggle('is-collapsed');

    toggleSetButton.setAttribute(
      'aria-expanded',
      String(!isCollapsed)
    );

    return;
  }

  const removeSetButton = event.target.closest('[data-remove-set]');

  if (removeSetButton) {
    const setCard = removeSetButton.closest('[data-set]');

    if (setsContainer.children.length <= 1) {
      setMessage(
        formMessage,
        'El pedido debe tener al menos un set.',
        'error'
      );
      return;
    }

    setCard.remove();
    updateSetTitles();
    updateFormSummary();
    return;
  }

  const addElementButton = event.target.closest('[data-add-element]');

  if (addElementButton) {
    const setCard = addElementButton.closest('[data-set]');
    const elementsList = setCard.querySelector('[data-elements]');

    createElementRow(elementsList);
    updateFormSummary();
    return;
  }

  const removeElementButton = event.target.closest('[data-remove-element]');

  if (removeElementButton) {
    const elementsList = removeElementButton.closest('[data-elements]');

    if (elementsList.children.length <= 1) {
      setMessage(
        formMessage,
        'Cada set debe tener al menos un elemento.',
        'error'
      );
      return;
    }

    removeElementButton.closest('[data-element]').remove();
    updateFormSummary();
  }
});

// Actualizar el título del set mientras se escribe su nombre.
setsContainer.addEventListener('input', (event) => {
  if (event.target.matches('[data-set-name]')) {
    updateSetTitles();
  }
});

orderForm.addEventListener('input', (event) => {
  if (
    event.target.matches(
      '[data-element-name], [data-quantity], [data-unit-price], [data-owner], #shipping-cost'
    )
  ) {
    updateFormSummary();
  }
});

orderForm.addEventListener('change', (event) => {
  if (
    event.target.matches(
      '[data-quantity], [data-unit-price], [data-owner], #shipping-cost'
    )
  ) {
    updateFormSummary();
  }
});

function updateSetTitles() {
  const cards = setsContainer.querySelectorAll('[data-set]');

  cards.forEach((card, index) => {
    const title = card.querySelector('.set-form-header h4');
    const nameInput = card.querySelector('[data-set-name]');
    const setName = nameInput?.value.trim();

    title.textContent = setName || `Set ${index + 1}`;
  });
}

// --------------------------------------------------
// FORMULARIO: RESUMEN EN TIEMPO REAL
// --------------------------------------------------

function getFormItems() {
  const sets = [];

  setsContainer.querySelectorAll('[data-set]').forEach((setCard) => {
    const elements = [];

    setCard.querySelectorAll('[data-element]').forEach((row) => {
      elements.push({
        quantity: Number(row.querySelector('[data-quantity]').value) || 0,
        unit_price: Number(row.querySelector('[data-unit-price]').value) || 0,
        is_for_friend: row.querySelector('[data-owner]').value === 'true'
      });
    });

    sets.push({ elementos: elements });
  });

  return sets;
}

function updateFormSummary() {
  const order = {
    shipping_cost: document.getElementById('shipping-cost').value,
    sets: getFormItems()
  };

  const calculation = calculateOrder(order);

  document.getElementById('preview-user-subtotal').textContent =
    formatCurrency(calculation.userSubtotal);

  document.getElementById('preview-friend-subtotal').textContent =
    formatCurrency(calculation.friendSubtotal);

  document.getElementById('preview-shipping').textContent =
    formatCurrency(calculation.shipping);

  document.getElementById('preview-total').textContent =
    formatCurrency(calculation.total);

  document.getElementById('preview-user-shipping').textContent =
    formatCurrency(calculation.userShipping);

  document.getElementById('preview-friend-shipping').textContent =
    formatCurrency(calculation.friendShipping);

  document.getElementById('preview-user-total').textContent =
    formatCurrency(calculation.userTotal);

  document.getElementById('preview-friend-total').textContent =
    formatCurrency(calculation.friendTotal);

  setsContainer.querySelectorAll('[data-element]').forEach((row) => {
    const quantity = Number(row.querySelector('[data-quantity]').value) || 0;
    const price = Number(row.querySelector('[data-unit-price]').value) || 0;

    row.querySelector('[data-line-total]').textContent =
      `Importe: ${formatCurrency(quantity * price)}`;
  });
}

// --------------------------------------------------
// FORMULARIO: VALIDACIÓN Y RECOPILACIÓN
// --------------------------------------------------

function collectOrderData() {
  const formData = new FormData(orderForm);
  const sets = [];

  setsContainer.querySelectorAll('[data-set]').forEach((setCard) => {
    const name = setCard.querySelector('[data-set-name]').value.trim();
    const url = setCard.querySelector('[data-set-url]').value.trim();

    const elementos = [];

    setCard.querySelectorAll('[data-element]').forEach((row) => {
      elementos.push({
        name: row.querySelector('[data-element-name]').value.trim(),
        quantity: Number(row.querySelector('[data-quantity]').value),
        unit_price: Number(row.querySelector('[data-unit-price]').value),
        is_for_friend: row.querySelector('[data-owner]').value === 'true'
      });
    });

    sets.push({
      name,
      url: url || null,
      elementos
    });
  });

  return {
    order: {
      order_number: formData.get('order_number').trim(),
      order_url: formData.get('order_url').trim() || null,
      status: formData.get('status'),
      order_date: formData.get('order_date'),
      estimated_delivery_date:
        formData.get('estimated_delivery_date') || null,
      shipped_date: formData.get('shipped_date') || null,
      delivered_date: formData.get('delivered_date') || null,
      tracking_number: formData.get('tracking_number').trim() || null,
      shipping_cost: Number(formData.get('shipping_cost')),
      notes: formData.get('notes').trim() || null
    },
    sets
  };
}

function validateOrderData(data) {
  if (!data.order.order_number) {
    return 'El número de pedido es obligatorio.';
  }

  if (!data.order.order_date) {
    return 'La fecha del pedido es obligatoria.';
  }

  if (
    !Number.isFinite(data.order.shipping_cost) ||
    data.order.shipping_cost < 0
  ) {
    return 'Los gastos de envío deben ser un importe válido igual o superior a cero.';
  }

  if (data.sets.length === 0) {
    return 'El pedido debe tener al menos un set.';
  }

  for (let setIndex = 0; setIndex < data.sets.length; setIndex++) {
    const set = data.sets[setIndex];

    if (!set.name) {
      return `El set ${setIndex + 1} necesita un nombre.`;
    }

    if (set.elementos.length === 0) {
      return `El set ${setIndex + 1} debe tener al menos un elemento.`;
    }

    for (
      let itemIndex = 0;
      itemIndex < set.elementos.length;
      itemIndex++
    ) {
      const item = set.elementos[itemIndex];

      if (!item.name) {
        return `Falta el nombre de un elemento del set ${setIndex + 1}.`;
      }

      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        return `La cantidad del elemento "${item.name}" debe ser un entero mayor que cero.`;
      }

      if (
        !Number.isFinite(item.unit_price) ||
        item.unit_price < 0
      ) {
        return `El precio de "${item.name}" no es válido.`;
      }
    }
  }

  return null;
}

// --------------------------------------------------
// FORMULARIO: RESTABLECER Y CANCELAR EDICIÓN
// --------------------------------------------------

function resetOrderForm() {
  editingOrderId = null;

  orderForm.reset();
  setsContainer.replaceChildren();

  document.getElementById('order-date').value = getTodayDate();
  document.getElementById('shipping-cost').value = '0';

  createSetCard();

  orderFormTitle.textContent = 'Registrar pedido';
  saveOrderButton.textContent = 'Guardar pedido';
  cancelEditButton.classList.add('hidden');
  cancelEditButton.disabled = false;

  setMessage(formMessage);
  updateFormSummary();
}

// Reiniciar el formulario manualmente.
// No modifica ningún pedido que ya esté guardado en Supabase.
resetFormButton.addEventListener('click', async () => {
  const confirmed = await confirmInApp({
    title: 'Reiniciar formulario',
    message: editingOrderId !== null
      ? 'Estás editando un pedido. Si reinicias, perderás los cambios que no hayas guardado. El pedido original no se modificará. ¿Quieres continuar?'
      : 'Se borrarán todos los datos introducidos en el formulario. ¿Quieres continuar?',
    confirmText: 'Reiniciar',
    cancelText: 'Seguir editando',
    danger: true
  });

  if (!confirmed) {
    return;
  }

  resetOrderForm();
});

function cancelEdit() {
  resetOrderForm();
  showView('orders');
}

cancelEditButton.addEventListener('click', cancelEdit);

// --------------------------------------------------
// FORMULARIO: CARGAR PEDIDO PARA EDITAR
// --------------------------------------------------

function editOrder(orderId) {
  if (!canManageOrders) {
    setMessage(orderMessage, 'Tu cuenta solo tiene permisos de lectura.', 'error');
    return;
  }

  const order = ordersCache.find((item) => item.id === orderId);

  if (!order) {
    setMessage(
      orderMessage,
      'No se ha encontrado el pedido que quieres editar. Actualiza el listado e inténtalo de nuevo.',
      'error'
    );
    return;
  }

  editingOrderId = order.id;

  document.getElementById('order-number').value = order.order_number || '';
  document.getElementById('order-date').value = order.order_date || '';
  document.getElementById('order-url').value = order.order_url || '';
  document.getElementById('order-status').value = order.status || 'ordered';
  document.getElementById('shipping-cost').value = order.shipping_cost ?? 0;

  document.getElementById('estimated-delivery-date').value =
    order.estimated_delivery_date || '';

  document.getElementById('shipped-date').value =
    order.shipped_date || '';

  document.getElementById('delivered-date').value =
    order.delivered_date || '';

  document.getElementById('tracking-number').value =
    order.tracking_number || '';

  document.getElementById('order-notes').value =
    order.notes || '';

  setsContainer.replaceChildren();

  if (order.sets?.length) {
    order.sets.forEach((set) => createSetCard(set));
  } else {
    createSetCard();
  }

  orderFormTitle.textContent = `Editar pedido #${order.order_number}`;
  saveOrderButton.textContent = 'Guardar cambios';
  cancelEditButton.classList.remove('hidden');

  setMessage(
    formMessage,
    `Editando el pedido #${order.order_number}.`,
    'success'
  );

  updateFormSummary();
  showView('create');

  orderForm.scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
}

// --------------------------------------------------
// FORMULARIO: GUARDAR EN SUPABASE
// --------------------------------------------------

async function saveOrder(data) {
  if (!canManageOrders) {
    throw new Error('Tu cuenta solo tiene permisos de lectura.');
  }

  const { data: createdOrder, error: orderError } = await supabase
    .from('pedidos')
    .insert(data.order)
    .select('id')
    .single();

  if (orderError) {
    throw new Error(`No se pudo guardar el pedido: ${orderError.message}`);
  }

  const orderId = createdOrder.id;

  try {
    for (const set of data.sets) {
      const { data: createdSet, error: setError } = await supabase
        .from('sets')
        .insert({
          order_id: orderId,
          name: set.name,
          url: set.url
        })
        .select('id')
        .single();

      if (setError) {
        throw new Error(
          `No se pudo guardar el set "${set.name}": ${setError.message}`
        );
      }

      const elementsToInsert = set.elementos.map((item) => ({
        set_id: createdSet.id,
        name: item.name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        is_for_friend: item.is_for_friend
      }));

      const { error: elementsError } = await supabase
        .from('elementos')
        .insert(elementsToInsert);

      if (elementsError) {
        throw new Error(
          `No se pudieron guardar los elementos del set "${set.name}": ${elementsError.message}`
        );
      }
    }
  } catch (error) {
    const { error: rollbackError } = await supabase
      .from('pedidos')
      .delete()
      .eq('id', orderId);

    if (rollbackError) {
      throw new Error(
        `${error.message}. Además, no se pudo limpiar el pedido incompleto: ${rollbackError.message}. Comprueba los datos en Supabase.`
      );
    }

    throw new Error(
      `${error.message}. Se ha eliminado el pedido incompleto.`
    );
  }
}

async function updateOrder(orderId, data) {
  if (!canManageOrders) {
    throw new Error('Tu cuenta solo tiene permisos de lectura.');
  }

  const { error } = await supabase.rpc('actualizar_pedido', {
    p_order_id: orderId,
    p_order: data.order,
    p_sets: data.sets
  });

  if (error) {
    throw new Error(`No se pudo actualizar el pedido: ${error.message}`);
  }
}

orderForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!canManageOrders) {
    setMessage(orderMessage, 'Tu cuenta solo tiene permisos de lectura.', 'error');
    showView('orders');
    return;
  }

  setMessage(formMessage);

  if (!orderForm.reportValidity()) {
    return;
  }

  const data = collectOrderData();
  const validationError = validateOrderData(data);

  if (validationError) {
    setMessage(formMessage, validationError, 'error');
    return;
  }

  const isEditing = editingOrderId !== null;
  const orderId = editingOrderId;

  setLoading(
    saveOrderButton,
    true,
    isEditing ? 'Guardando cambios...' : 'Guardando pedido...'
  );

  resetFormButton.disabled = true;
  cancelEditButton.disabled = true;

  try {
    if (isEditing) {
      await updateOrder(orderId, data);
    } else {
      await saveOrder(data);
    }

    resetOrderForm();
    await loadOrders();

    setMessage(
      orderMessage,
      isEditing
        ? 'Pedido actualizado correctamente.'
        : 'Pedido guardado correctamente.',
      'success'
    );

    showView('orders');
  } catch (error) {
    setMessage(formMessage, error.message, 'error');
  } finally {
    setLoading(saveOrderButton, false);
    resetFormButton.disabled = false;
    cancelEditButton.disabled = false;
  }
});

// --------------------------------------------------
// AUTENTICACIÓN
// --------------------------------------------------

async function handleAuthState(session) {
  const user = session?.user || null;
  const nextUserId = user?.id || null;
  const nextCanManageOrders = nextUserId === ADMIN_USER_ID;

  // Comprobamos si realmente ha cambiado el usuario autenticado.
  const authenticationChanged =
    !authInitialized || authenticatedUserId !== nextUserId;

  if (user && authenticationChanged && canManageOrders && !nextCanManageOrders) {
    resetOrderForm();
  }

  authInitialized = true;
  authenticatedUserId = nextUserId;
  canManageOrders = nextCanManageOrders;
  showCreateButton.classList.toggle('hidden', !canManageOrders);

  if (user) {
    authSection.classList.add('hidden');
    appSection.classList.remove('hidden');

    userEmail.textContent = user.email || 'Usuario autenticado';

    setMessage(authMessage);

    // Solo cargamos pedidos y mostramos la vista inicial
    // cuando se inicia una sesión nueva.
    //
    // Las renovaciones de token y otros eventos de Supabase
    // no deben cambiar la vista actual ni tocar el formulario.
    if (authenticationChanged) {
      await loadOrders();
      showView('orders');
    }
  } else {
    authSection.classList.remove('hidden');
    appSection.classList.add('hidden');

    userEmail.textContent = '';

    if (authenticationChanged) {
      ordersList.replaceChildren();

      ordersCache = [];
      resetOrderForm();

      setMessage(orderMessage);
      setMessage(formMessage);
    }
  }
}

supabase.auth.onAuthStateChange((event, session) => {
  setTimeout(() => {
    handleAuthState(session);
  }, 0);
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;

  setMessage(authMessage);
  setLoading(loginButton, true, 'Iniciando sesión...');

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  setLoading(loginButton, false);

  if (error) {
    setMessage(
      authMessage,
      `No se pudo iniciar sesión: ${error.message}`,
      'error'
    );
    return;
  }

  setMessage(authMessage, 'Sesión iniciada correctamente.', 'success');
});

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;

  const { error } = await supabase.auth.signOut();

  logoutButton.disabled = false;

  if (error) {
    setMessage(
      orderMessage,
      `No se pudo cerrar sesión: ${error.message}`,
      'error'
    );
  }
});

// --------------------------------------------------
// PEDIDOS: CONSULTAR
// --------------------------------------------------

async function loadOrders() {
  ordersList.replaceChildren(
    createElement('p', 'empty-state', 'Cargando pedidos...')
  );

  refreshButton.disabled = true;

  try {
    const { data: orders, error } = await supabase
      .from('pedidos')
      .select(`
        id,
        order_number,
        order_url,
        status,
        order_date,
        estimated_delivery_date,
        shipped_date,
        delivered_date,
        tracking_number,
        shipping_cost,
        notes,
        created_at,
        sets (
          id,
          name,
          url,
          elementos (
            id,
            name,
            quantity,
            unit_price,
            is_for_friend
          )
        )
      `)
      .order('order_date', { ascending: false });

    if (error) {
      throw error;
    }

    ordersCache = orders || [];

    if (ordersCache.length === 0) {
      ordersList.replaceChildren(
        createElement('p', 'empty-state', 'Todavía no tienes pedidos.')
      );
      return;
    }

    ordersList.replaceChildren();

    ordersCache.forEach((order) => {
      ordersList.appendChild(createOrderElement(order));
    });
  } catch (error) {
    ordersList.replaceChildren(
      createElement(
        'p',
        'empty-state',
        `Error al cargar los pedidos: ${error.message}`
      )
    );
  } finally {
    refreshButton.disabled = false;
  }
}

// --------------------------------------------------
// PEDIDOS: ELIMINAR
// --------------------------------------------------

async function deleteOrder(orderId, actionButton) {
  if (!canManageOrders) {
    setMessage(orderMessage, 'Tu cuenta solo tiene permisos de lectura.', 'error');
    return;
  }

  const order = ordersCache.find((item) => item.id === orderId);

  if (!order) {
    setMessage(
      orderMessage,
      'No se ha encontrado el pedido que quieres eliminar.',
      'error'
    );
    return;
  }

  const confirmed = await confirmInApp({
    title: 'Eliminar pedido',
    message: `¿Seguro que quieres eliminar el pedido #${order.order_number}?\n\nSe eliminarán también todos sus sets y elementos. Esta acción no se puede deshacer.`,
    confirmText: 'Eliminar pedido',
    cancelText: 'Cancelar',
    danger: true
  });

  if (!confirmed) {
    return;
  }

  if (actionButton) {
    actionButton.disabled = true;
    actionButton.textContent = 'Eliminando...';
  }

  setMessage(orderMessage);

  try {
    const { error } = await supabase
      .from('pedidos')
      .delete()
      .eq('id', orderId);

    if (error) {
      throw error;
    }

    if (editingOrderId === orderId) {
      resetOrderForm();
    }

    await loadOrders();

    setMessage(
      orderMessage,
      `Pedido #${order.order_number} eliminado correctamente.`,
      'success'
    );
  } catch (error) {
    setMessage(
      orderMessage,
      `No se pudo eliminar el pedido: ${error.message}`,
      'error'
    );

    if (actionButton) {
      actionButton.disabled = false;
      actionButton.textContent = 'Eliminar';
    }
  }
}

ordersList.addEventListener('click', (event) => {
  const setToggleButton = event.target.closest('[data-toggle-order-set]');

  if (setToggleButton) {
    const setCard = setToggleButton.closest('.set-card');
    const isCollapsed = setCard.classList.toggle('is-collapsed');

    setToggleButton.setAttribute('aria-expanded', String(!isCollapsed));
    return;
  }

  const editButton = event.target.closest('[data-edit-order]');

  if (editButton) {
    editOrder(editButton.dataset.editOrder);
    return;
  }

  const deleteButton = event.target.closest('[data-delete-order]');

  if (deleteButton) {
    deleteOrder(deleteButton.dataset.deleteOrder, deleteButton);
  }
});

// --------------------------------------------------
// PEDIDOS: CREAR ELEMENTO VISUAL
// --------------------------------------------------

function createOrderElement(order) {
  const card = document.createElement('details');
  card.className = 'order-card';

  const header = document.createElement('summary');
  header.className = 'order-card-summary';

  const main = createElement('div', 'order-summary-main');

  const chevron = createElement('span', 'order-chevron', '›');

  const summaryText = createElement('div', 'order-summary-text');

  const orderNumber = createElement(
    'h3',
    'order-number',
    order.order_number
  );

  const orderMeta = [`Realizado el ${formatDate(order.order_date)}`];

  if (order.status === 'delivered' && order.delivered_date) {
    orderMeta.push(`Recibido el ${formatDate(order.delivered_date)}`);
  } else if (order.status !== 'delivered' && order.estimated_delivery_date) {
    orderMeta.push(
      `Entrega estimada: ${formatDate(order.estimated_delivery_date)}`
    );
  }

  if (order.tracking_number && order.status !== 'delivered') {
    orderMeta.push(`#${order.tracking_number}`);
  }

  summaryText.append(
    orderNumber,
    createElement('p', 'order-date order-meta', orderMeta.join(' · '))
  );

  main.append(chevron, summaryText);

  const side = createElement('div', 'order-summary-side');

  const status = createElement(
    'span',
    `status-badge status-${order.status}`,
    getStatusLabel(order.status)
  );

  side.appendChild(status);
  header.append(main, side);

  const content = createElement('div', 'order-card-content');

  if (order.order_url) {
    const link = createElement('a', 'order-link', 'Ver pedido original');
    link.href = order.order_url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    content.appendChild(link);
  }

  const details = createElement('div', 'order-details');

  appendDetail(
    details,
    'Entrega estimada',
    formatDate(order.estimated_delivery_date)
  );

  appendDetail(
    details,
    'Fecha de envío',
    formatDate(order.shipped_date)
  );

  appendDetail(
    details,
    'Fecha de entrega',
    formatDate(order.delivered_date)
  );

  appendDetail(
    details,
    'Número de tracking',
    order.tracking_number || 'No disponible'
  );

  content.appendChild(details);

  const setList = createElement('div', 'set-list');

  if (!order.sets || order.sets.length === 0) {
    setList.appendChild(
      createElement('p', 'empty-state', 'Este pedido todavía no tiene sets.')
    );
  } else {
    order.sets.forEach((set) => {
      setList.appendChild(createSetElement(set));
    });
  }

  content.appendChild(setList);

  const calculation = calculateOrder(order);
  content.appendChild(createOrderSummary(calculation));

  if (order.notes) {
    const notes = createElement(
      'p',
      'order-date',
      `Observaciones: ${order.notes}`
    );

    notes.style.marginTop = '16px';
    content.appendChild(notes);
  }

  if (canManageOrders) {
    const actions = createElement('div', 'order-actions');

    const editButton = createElement(
      'button',
      'button button-secondary',
      'Editar'
    );

    editButton.type = 'button';
    editButton.dataset.editOrder = order.id;

    const deleteButton = createElement(
      'button',
      'button button-danger',
      'Eliminar'
    );

    deleteButton.type = 'button';
    deleteButton.dataset.deleteOrder = order.id;

    actions.append(editButton, deleteButton);
    content.appendChild(actions);
  }

  card.append(header, content);

  return card;
}

function appendDetail(container, label, value) {
  const item = createElement('div', 'detail-item');

  item.append(
    createElement('span', 'detail-label', label),
    createElement('span', 'detail-value', value)
  );

  container.appendChild(item);
}

// --------------------------------------------------
// SETS Y ELEMENTOS DEL LISTADO
// --------------------------------------------------

function createSetElement(set) {
  const card = createElement('section', 'set-card');
  card.classList.add('is-collapsed');

  const header = createElement('div', 'set-card-header');
  const heading = createElement('h3', 'set-name');
  const toggleButton = createElement('button', 'set-toggle');
  toggleButton.type = 'button';
  toggleButton.dataset.toggleOrderSet = '';
  toggleButton.setAttribute('aria-expanded', 'false');

  const icon = createElement('span', 'set-toggle-icon', '›');
  const name = createElement('span', 'set-name-title', set.name);
  toggleButton.append(icon, name);
  heading.appendChild(toggleButton);
  header.appendChild(heading);

  if (set.url) {
    const link = createElement('a', 'set-link', '↗');
    link.href = set.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', `Abrir ${set.name} en una pestaña nueva`);
    header.appendChild(link);
  }

  card.appendChild(header);

  const elementList = createElement('div', 'element-list');

  if (!set.elementos || set.elementos.length === 0) {
    elementList.appendChild(
      createElement('p', 'order-date', 'Este set no tiene elementos.')
    );
  } else {
    set.elementos.forEach((item) => {
      elementList.appendChild(createItemElement(item));
    });
  }

  card.appendChild(elementList);

  return card;
}

function createItemElement(item) {
  const row = createElement('div', 'element-item');
  const info = createElement('div', 'element-info');

  const name = createElement('span', 'element-name', item.name);

  const meta = createElement(
    'span',
    'element-meta',
    `${item.quantity} × ${formatCurrency(item.unit_price)}`
  );

  const owner = createElement(
    'span',
    item.is_for_friend ? 'element-owner friend' : 'element-owner',
    item.is_for_friend ? 'Para tu colega' : 'Para ti'
  );

  info.append(name, meta, owner);

  const lineTotal = Number(item.quantity) * Number(item.unit_price);

  const price = createElement(
    'span',
    'element-price',
    formatCurrency(lineTotal)
  );

  row.append(info, price);

  return row;
}

// --------------------------------------------------
// RESUMEN ECONÓMICO DEL LISTADO
// --------------------------------------------------

function createOrderSummary(calculation) {
  const summary = createElement('div', 'order-summary');

  summary.append(
    createSummaryRow('Tus productos', calculation.userSubtotal),
    createSummaryRow('Productos de tu colega', calculation.friendSubtotal),
    createSummaryRow('Subtotal', calculation.subtotal),
    createSummaryRow('Gastos de envío', calculation.shipping)
  );

  const total = createElement('div', 'summary-row summary-total');

  total.append(
    createElement('span', '', 'Total del pedido'),
    createElement('strong', '', formatCurrency(calculation.total))
  );

  summary.appendChild(total);

  const split = createElement('div', 'summary-split');

  split.appendChild(createElement('h3', '', 'Reparto de gastos'));

  split.append(
    createSummaryRow('Tu parte del envío', calculation.userShipping),
    createSummaryRow('Parte del envío de tu colega', calculation.friendShipping),
    createSummaryRow('Tu total', calculation.userTotal),
    createSummaryRow('Total de tu colega', calculation.friendTotal)
  );

  summary.appendChild(split);

  return summary;
}

function createSummaryRow(label, amount) {
  const row = createElement('div', 'summary-row');

  row.append(
    createElement('span', '', label),
    createElement('strong', '', formatCurrency(amount))
  );

  return row;
}

// --------------------------------------------------
// PEDIDOS: ACTUALIZAR LISTADO
// --------------------------------------------------

refreshButton.addEventListener('click', async () => {
  setMessage(orderMessage);
  await loadOrders();
});

// --------------------------------------------------
// INICIO
// --------------------------------------------------

async function initializeApp() {
  document.getElementById('order-date').value = getTodayDate();

  createSetCard();

  const { data, error } = await supabase.auth.getSession();

  if (error) {
    setMessage(
      authMessage,
      `No se pudo comprobar la sesión: ${error.message}`,
      'error'
    );
    return;
  }

  await handleAuthState(data.session);
}

initializeApp();
