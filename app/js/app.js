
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

const ordersList = document.getElementById('orders-list');
const refreshButton = document.getElementById('refresh-button');
const orderMessage = document.getElementById('order-message');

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
    // Trabajamos en céntimos para evitar errores de redondeo.
    const shippingCents = Math.round(shipping * 100);
    const userSubtotalCents = Math.round(userSubtotal * 100);
    const subtotalCents = Math.round(subtotal * 100);

    userShipping = Math.round(
      shippingCents * userSubtotalCents / subtotalCents
    ) / 100;

    // El resto se asigna a la otra persona para que
    // el reparto siempre sume exactamente el envío.
    friendShipping = Math.round(
      (shippingCents / 100 - userShipping) * 100
    ) / 100;
  } else {
    // Si no hay productos, no podemos calcular proporciones.
    // Dejamos el envío asignado íntegramente al usuario.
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
// AUTENTICACIÓN
// --------------------------------------------------

async function handleAuthState(session) {
  const user = session?.user;

  if (user) {
    authSection.classList.add('hidden');
    appSection.classList.remove('hidden');

    userEmail.textContent = user.email || 'Usuario autenticado';

    setMessage(authMessage);

    await loadOrders();
  } else {
    authSection.classList.remove('hidden');
    appSection.classList.add('hidden');

    userEmail.textContent = '';
    ordersList.replaceChildren();

    setMessage(orderMessage);
  }
}

supabase.auth.onAuthStateChange((event, session) => {
  setTimeout(() => {
    handleAuthState(session);
  }, 0);
});

// Inicio de sesión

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

// Cerrar sesión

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

  refreshButton.disabled = false;

  if (error) {
    ordersList.replaceChildren(
      createElement(
        'p',
        'empty-state',
        `Error al cargar los pedidos: ${error.message}`
      )
    );
    return;
  }

  if (!orders || orders.length === 0) {
    ordersList.replaceChildren(
      createElement('p', 'empty-state', 'Todavía no tienes pedidos.')
    );
    return;
  }

  ordersList.replaceChildren();

  orders.forEach((order) => {
    ordersList.appendChild(createOrderElement(order));
  });
}

// --------------------------------------------------
// PEDIDOS: CREAR ELEMENTO VISUAL
// --------------------------------------------------

function createOrderElement(order) {
  const card = createElement('article', 'order-card');

  const header = createElement('div', 'order-card-header');
  const headingInfo = createElement('div');

  const orderNumber = createElement(
    'h3',
    'order-number',
    `Pedido #${order.order_number}`
  );

  const orderDate = createElement(
    'p',
    'order-date',
    `Realizado el ${formatDate(order.order_date)}`
  );

  headingInfo.append(orderNumber, orderDate);

  if (order.order_url) {
    const link = createElement('a', 'order-link', 'Ver pedido original');
    link.href = order.order_url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    headingInfo.appendChild(link);
  }

  const status = createElement(
    'span',
    `status-badge status-${order.status}`,
    getStatusLabel(order.status)
  );

  header.append(headingInfo, status);

  card.appendChild(header);

  // Fechas y seguimiento

  const details = createElement('div', 'order-details');

  appendDetail(details, 'Entrega estimada', formatDate(order.estimated_delivery_date));
  appendDetail(details, 'Fecha de envío', formatDate(order.shipped_date));
  appendDetail(details, 'Fecha de entrega', formatDate(order.delivered_date));
  appendDetail(details, 'Número de tracking', order.tracking_number || 'No disponible');

  card.appendChild(details);

  // Sets y elementos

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

  card.appendChild(setList);

  // Resumen económico

  const calculation = calculateOrder(order);
  const summary = createOrderSummary(calculation);

  card.appendChild(summary);

  // Observaciones

  if (order.notes) {
    const notes = createElement(
      'p',
      'order-date',
      `Observaciones: ${order.notes}`
    );

    card.appendChild(notes);
  }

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
// SETS Y ELEMENTOS
// --------------------------------------------------

function createSetElement(set) {
  const card = createElement('section', 'set-card');

  const heading = createElement('h3', 'set-name', set.name);

  if (set.url) {
    const link = createElement('a', '', set.name);
    link.href = set.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    heading.replaceChildren(link);
  }

  card.appendChild(heading);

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

  const name = createElement(
    'span',
    'element-name',
    item.name
  );

  const meta = createElement(
    'span',
    'element-meta',
    `${item.quantity} × ${formatCurrency(item.unit_price)}`
  );

  const owner = createElement(
    'span',
    item.is_for_friend
      ? 'element-owner friend'
      : 'element-owner',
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
// RESUMEN ECONÓMICO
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
