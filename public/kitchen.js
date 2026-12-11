const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const gridElement = document.querySelector('#order-grid');
const countElement = document.querySelector('#order-count');
const statusElement = document.querySelector('#kitchen-status');
const updatedElement = document.querySelector('#updated-at');
const refreshButton = document.querySelector('#refresh-button');

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function renderOrders(orders) {
  countElement.textContent = String(orders.length);
  if (orders.length === 0) {
    gridElement.innerHTML = '<p class="empty-orders">No pickup orders yet. New orders will appear here.</p>';
    return;
  }

  gridElement.innerHTML = orders.map((order) => {
    const orderTime = new Date(order.createdAt);
    const itemList = Array.isArray(order.items) ? order.items : [];
    const items = itemList.map((item) => `
      <li><span class="item-quantity">${escapeHtml(item.quantity)}&times;</span><span>${escapeHtml(item.name)}</span></li>
    `).join('');
    const note = order.note
      ? `<p class="order-note"><span>NOTE</span>${escapeHtml(order.note)}</p>`
      : '';

    return `
      <article class="order-card">
        <header class="order-card-header">
          <div><span class="order-label">ORDER</span><h2>#${escapeHtml(order.id)}</h2></div>
          <time datetime="${escapeHtml(orderTime.toISOString())}">${escapeHtml(orderTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</time>
        </header>
        <p class="customer-name">${escapeHtml(order.customerName)}</p>
        <ul class="order-items">${items}</ul>
        ${note}
        <footer class="order-card-footer"><span>Total</span><strong>${currency.format(order.totalCents / 100)}</strong></footer>
      </article>
    `;
  }).join('');
}

async function loadOrders() {
  refreshButton.disabled = true;
  statusElement.textContent = 'Loading orders...';
  statusElement.classList.remove('error');

  try {
    const response = await fetch('/api/orders', { headers: { Accept: 'application/json' } });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Orders could not be loaded.');

    renderOrders(payload.orders);
    statusElement.textContent = payload.orders.length === 1 ? '1 order in queue' : `${payload.orders.length} orders in queue`;
    updatedElement.textContent = `Last updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}`;
  } catch (error) {
    statusElement.textContent = error.message;
    statusElement.classList.add('error');
  } finally {
    refreshButton.disabled = false;
  }
}

refreshButton.addEventListener('click', loadOrders);
loadOrders();
window.setInterval(loadOrders, 30000);
