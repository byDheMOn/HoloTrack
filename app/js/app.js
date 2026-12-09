import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
} from '../config.js';

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

// Elementos de la interfaz
const loginSection = document.querySelector('#login-section');
const appSection = document.querySelector('#app-section');
const loginForm = document.querySelector('#login-form');
const orderForm = document.querySelector('#order-form');
const logoutButton = document.querySelector('#logout-button');
const ordersList = document.querySelector('#orders-list');
const ordersMessage = document.querySelector('#orders-message');
const statusElement = document.querySelector('#status');

function showStatus(message, isError = false) {
  statusElement.textContent = message;
  statusElement.style.color = isError ? '#dc2626' : '#15803d';
}

// LOGIN
loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = document.querySelector('#email').value;
  const password = document.querySelector('#password').value;

  showStatus('Iniciando sesión...');

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    showStatus(error.message, true);
    return;
  }

  showStatus('Sesión iniciada correctamente.');
});

// GESTIÓN DE SESIÓN
async function updateSession() {
  const { data: { session }, error } = await supabase.auth.getSession();

  if (error) {
    showStatus(error.message, true);
    return;
  }

  const loggedIn = Boolean(session);

  loginSection.classList.toggle('hidden', loggedIn);
  appSection.classList.toggle('hidden', !loggedIn);

  if (loggedIn) {
    await loadOrders();
  }
}

supabase.auth.onAuthStateChange((event, session) => {
  loginSection.classList.toggle('hidden', Boolean(session));
  appSection.classList.toggle('hidden', !session);

  if (session) {
    // Deferimos la consulta para no ejecutar otra operación
    // de Supabase dentro del callback de autenticación.
    setTimeout(() => loadOrders(), 0);
  } else {
    ordersList.replaceChildren();
  }
});

// AÑADIR PEDIDO
orderForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const producto = document.querySelector('#product').value.trim();
  const tienda = document.querySelector('#store').value.trim();
  const precio = Number(document.querySelector('#price').value);

  if (!producto || !Number.isFinite(precio) || precio < 0) {
    showStatus('Comprueba el producto y el precio.', true);
    return;
  }

  const { error } = await supabase
    .from('pedidos_prueba')
    .insert({
      producto,
      tienda: tienda || null,
      precio
    });

  if (error) {
    showStatus(error.message, true);
    return;
  }

  orderForm.reset();
  document.querySelector('#price').value = '0';

  showStatus('Pedido guardado correctamente.');
  await loadOrders();
});

// CONSULTAR PEDIDOS
async function loadOrders() {
  ordersMessage.textContent = 'Cargando pedidos...';
  ordersList.replaceChildren();

  const { data, error } = await supabase
    .from('pedidos_prueba')
    .select('id, producto, tienda, precio, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    ordersMessage.textContent = 'No se pudieron cargar los pedidos.';
    showStatus(error.message, true);
    return;
  }

  ordersMessage.textContent = data.length
    ? `${data.length} pedido(s) encontrado(s).`
    : 'Todavía no tienes pedidos.';

  data.forEach((order) => {
    const article = document.createElement('article');
    article.className = 'order';

    const details = document.createElement('div');

    const title = document.createElement('strong');
    title.textContent = order.producto;

    const description = document.createElement('p');
    description.textContent =
      `${order.tienda || 'Sin tienda'} · ${Number(order.precio).toFixed(2)} €`;

    details.append(title, description);

    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-button';
    deleteButton.textContent = 'Eliminar';

    deleteButton.addEventListener('click', () => {
      deleteOrder(order.id);
    });

    article.append(details, deleteButton);
    ordersList.append(article);
  });
}

// ELIMINAR PEDIDO
async function deleteOrder(id) {
  if (!confirm('¿Quieres eliminar este pedido?')) {
    return;
  }

  const { error } = await supabase
    .from('pedidos_prueba')
    .delete()
    .eq('id', id);

  if (error) {
    showStatus(error.message, true);
    return;
  }

  showStatus('Pedido eliminado.');
  await loadOrders();
}

// CERRAR SESIÓN
logoutButton.addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut();

  if (error) {
    showStatus(error.message, true);
    return;
  }

  showStatus('Sesión cerrada.');
});

// Comprobar si ya había una sesión iniciada
updateSession();
