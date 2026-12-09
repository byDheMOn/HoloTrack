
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

const orderForm = document.getElementById('order-form');
const saveButton = document.getElementById('save-button');
const orderMessage = document.getElementById('order-message');

const ordersList = document.getElementById('orders-list');
const refreshButton = document.getElementById('refresh-button');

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

function createElement(tag, className, text = '') {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  element.textContent = text;

  return element;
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

// Escuchamos los cambios de sesión.
// Diferimos el trabajo para evitar operaciones asíncronas
// dentro del callback interno de autenticación de Supabase.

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
    .from('pedidos_prueba')
    .select('id, producto, tienda, precio, created_at')
    .order('created_at', { ascending: false });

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
  const item = createElement('article', 'order-item');

  const info = createElement('div', 'order-info');

  const product = createElement(
    'strong',
    '',
    order.producto
  );

  const store = createElement(
    'p',
    'order-store',
    order.tienda || 'Tienda no indicada'
  );

  info.append(product, store);

  const price = createElement(
    'span',
    'order-price',
    currencyFormatter.format(Number(order.precio))
  );

  const deleteButton = createElement(
    'button',
    'delete-button',
    'Eliminar'
  );

  deleteButton.type = 'button';

  deleteButton.addEventListener('click', async () => {
    await deleteOrder(order.id, deleteButton);
  });

  item.append(info, price, deleteButton);

  return item;
}

// --------------------------------------------------
// PEDIDOS: GUARDAR
// --------------------------------------------------

orderForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const product = document.getElementById('product').value.trim();
  const store = document.getElementById('store').value.trim();
  const price = document.getElementById('price').value;

  if (!product) {
    setMessage(orderMessage, 'Introduce el nombre del producto.', 'error');
    return;
  }

  if (price === '' || !Number.isFinite(Number(price)) || Number(price) < 0) {
    setMessage(orderMessage, 'Introduce un precio válido.', 'error');
    return;
  }

  setMessage(orderMessage);

  setLoading(saveButton, true, 'Guardando...');

  const { error } = await supabase
    .from('pedidos_prueba')
    .insert({
      producto: product,
      tienda: store || null,
      precio: Number(price)
    });

  setLoading(saveButton, false);

  if (error) {
    setMessage(
      orderMessage,
      `No se pudo guardar el pedido: ${error.message}`,
      'error'
    );
    return;
  }

  orderForm.reset();

  document.getElementById('price').value = '0';

  setMessage(
    orderMessage,
    'Pedido guardado correctamente.',
    'success'
  );

  await loadOrders();
});

// --------------------------------------------------
// PEDIDOS: ELIMINAR
// --------------------------------------------------

async function deleteOrder(orderId, button) {
  const confirmed = window.confirm(
    '¿Seguro que quieres eliminar este pedido?'
  );

  if (!confirmed) {
    return;
  }

  button.disabled = true;
  button.textContent = 'Eliminando...';

  const { error } = await supabase
    .from('pedidos_prueba')
    .delete()
    .eq('id', orderId);

  if (error) {
    button.disabled = false;
    button.textContent = 'Eliminar';

    setMessage(
      orderMessage,
      `No se pudo eliminar el pedido: ${error.message}`,
      'error'
    );

    return;
  }

  setMessage(
    orderMessage,
    'Pedido eliminado correctamente.',
    'success'
  );

  await loadOrders();
}

// --------------------------------------------------
// PEDIDOS: ACTUALIZAR LISTADO
// --------------------------------------------------

refreshButton.addEventListener('click', async () => {
  setMessage(orderMessage);
  await loadOrders();
});
