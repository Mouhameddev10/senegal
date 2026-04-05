const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'admin123';

/** Image de secours si l’upload échoue ou si aucun fichier */
const DEFAULT_CAR_IMAGE = 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?w=800&q=80';

/**
 * Base URL du serveur API. Vide = même origine (ex. http://localhost:3000/admin → API sur :3000).
 * Si vous ouvrez l’admin via Live Server (port 5500, etc.), on pointe vers le port 3000.
 */
function getApiBase() {
    try {
        if (window.location.protocol === 'file:') {
            return 'http://localhost:3000';
        }
        const port = window.location.port;
        const host = window.location.hostname;
        const devPorts = new Set(['5500', '5501', '8080', '5173', '4200', '3001']);
        if (devPorts.has(port)) {
            return `http://${host}:3000`;
        }
        return '';
    } catch {
        return '';
    }
}

function apiUrl(path) {
    const p = path.startsWith('/') ? path : `/${path}`;
    const base = getApiBase();
    return base ? `${base}${p}` : p;
}

const adminAuthSection = document.getElementById('adminAuthSection');
const adminDashboard = document.getElementById('adminDashboard');
const adminLoginForm = document.getElementById('adminLoginForm');
const adminLoginError = document.getElementById('adminLoginError');
const logoutAdmin = document.getElementById('logoutAdmin');

const adminCarTableBody = document.querySelector('#adminCarTable tbody');
const orderList = document.getElementById('orderList');
const cartList = document.getElementById('cartList');
const adminAddCarForm = document.getElementById('adminAddCarForm');
const carImageInput = document.getElementById('car-image-admin');
const carImagePreview = document.getElementById('car-image-preview');
let editingCarId = null;
let editingCarImageUrl = '';

function checkSession() {
    return localStorage.getItem('adminLoggedIn') === 'true';
}

function showDashboard() {
    adminAuthSection.style.display = 'none';
    adminDashboard.style.display = 'block';
    loadCars();
    loadCarts();
    loadOrders();
}

function showLogin() {
    adminAuthSection.style.display = 'block';
    adminDashboard.style.display = 'none';
}

if (checkSession()) {
    showDashboard();
} else {
    showLogin();
}

if (carImageInput && carImagePreview) {
    carImageInput.addEventListener('change', () => {
        const file = carImageInput.files[0];
        if (!file) {
            carImagePreview.innerHTML = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = (event) => {
            carImagePreview.innerHTML = `<img src="${event.target.result}" style="width:100%; height:100%; object-fit:cover;" />`;
        };
        reader.readAsDataURL(file);
    });
}

adminLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const username = document.getElementById('admin-username').value.trim();
    const password = document.getElementById('admin-password').value;

    try {
        const response = await fetch(apiUrl('/api/login'), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (data.success) {
            localStorage.setItem('adminLoggedIn', 'true');
            localStorage.setItem('adminToken', data.token);
            adminLoginError.style.display = 'none';
            showDashboard();
        } else {
            adminLoginError.style.display = 'block';
            adminLoginError.textContent = data.message || 'Identifiants incorrects.';
        }
    } catch (error) {
        console.error('Erreur de connexion:', error);
        adminLoginError.style.display = 'block';
        adminLoginError.textContent = 'Erreur de connexion au serveur.';
    }
});

logoutAdmin.addEventListener('click', () => {
    localStorage.removeItem('adminLoggedIn');
    localStorage.removeItem('adminToken');
    showLogin();
});

async function loadCars() {
    try {
        const token = localStorage.getItem('adminToken') || 'admin-token-secure';
        const response = await fetch(apiUrl('/api/cars'), {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });
        if (!response.ok) throw new Error('Erreur chargement voitures');
        const cars = await response.json();
        if (!Array.isArray(cars)) throw new Error('Réponse API invalide');
        renderCarTable(cars);
        if (!editingCarId) {
            resetAdminForm();
        }
    } catch (error) {
        console.error(error);
        adminCarTableBody.innerHTML = '<tr><td colspan="7">Impossible de charger les voitures.</td></tr>';
    }
}

function renderCarTable(cars) {
    adminCarTableBody.innerHTML = cars.length === 0
        ? '<tr><td colspan="7">Aucune voiture trouvée.</td></tr>'
        : cars.map(car => `
            <tr>
                <td>${car.id}</td>
                <td><img src="${String(car.image).replace(/"/g, '&quot;')}" alt="${escapeHtml(String(car.name))}" style="width:80px;height:50px;object-fit:cover;border-radius:6px;"/></td>
                <td>${escapeHtml(String(car.name))}</td>
                <td>${escapeHtml(String(car.category))}</td>
                <td>${new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', minimumFractionDigits: 0 }).format(car.price)}</td>
                <td>${escapeHtml(String(car.description))}</td>
                <td>
                    <button type="button" class="btn btn-small btn-secondary" data-action="edit" data-car-id="${car.id}">Modifier</button>
                    <button type="button" class="btn btn-small btn-danger" data-action="delete" data-car-id="${car.id}">Supprimer</button>
                </td>
            </tr>
        `).join('');
}

adminDashboard.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action][data-car-id]');
    if (!btn) return;
    const table = document.getElementById('adminCarTable');
    if (!table || !table.contains(btn)) return;
    const id = parseInt(btn.getAttribute('data-car-id'), 10);
    if (Number.isNaN(id)) return;
    const action = btn.getAttribute('data-action');
    if (action === 'edit') {
        editCar(id);
    } else if (action === 'delete') {
        deleteCar(id);
    }
});

async function deleteCar(carId) {
    if (!confirm('Supprimer cette voiture ?')) return;

    try {
        const token = localStorage.getItem('adminToken') || 'admin-token-secure';
        const response = await fetch(apiUrl(`/api/cars/${carId}`), { 
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });
        if (!response.ok) throw new Error('Erreur suppression');
        await loadCars();
    } catch (error) {
        console.error(error);
        alert('Impossible de supprimer la voiture.');
    }
}

async function editCar(carId) {
    try {
        const token = localStorage.getItem('adminToken') || 'admin-token-secure';
        const response = await fetch(apiUrl('/api/cars'), {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });
        if (!response.ok) throw new Error('Erreur chargement voiture');
        const cars = await response.json();
        const car = cars.find(c => Number(c.id) === Number(carId));

        if (!car) {
            alert('Voiture introuvable.');
            return;
        }

        editingCarId = carId;
        editingCarImageUrl = car.image;
        document.getElementById('car-name-admin').value = car.name;
        document.getElementById('car-price-admin').value = car.price;
        document.getElementById('car-category-admin').value = car.category;
        document.getElementById('car-description-admin').value = car.description;
        // keep existing image if no new file is selected
        carImagePreview.innerHTML = `<img src="${car.image}" style="width:100%; height:100%; object-fit:cover;" />`;
        carImageInput.value = '';

        const submitBtn = adminAddCarForm.querySelector('button[type="submit"]');
        submitBtn.textContent = 'Mettre à jour';
        submitBtn.classList.add('btn-primary');
    } catch (error) {
        console.error(error);
        alert('Impossible de charger la voiture pour modification.');
    }
}

function resetAdminForm() {
    editingCarId = null;
    adminAddCarForm.reset();
    carImagePreview.innerHTML = '';
    const submitBtn = adminAddCarForm.querySelector('button[type="submit"]');
    submitBtn.textContent = 'Ajouter la voiture';
}

adminAddCarForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const file = carImageInput && carImageInput.files && carImageInput.files[0];
    let imageUrl = '';
    let uploadNote = '';

    if (file) {
        const formData = new FormData();
        formData.append('image', file);

        try {
            const uploadResponse = await fetch(apiUrl('/api/upload'), {
                method: 'POST',
                body: formData
            });

            if (!uploadResponse.ok) {
                let detail = '';
                try {
                    const errBody = await uploadResponse.json();
                    detail = errBody.detail || errBody.error || '';
                } catch (_) { /* ignore */ }
                uploadNote = 'L’image n’a pas pu être enregistrée sur le serveur' + (detail ? ` (${detail})` : '') + '. Une image par défaut a été utilisée ; vous pourrez modifier l’URL plus tard.';
                imageUrl = DEFAULT_CAR_IMAGE;
            } else {
                const data = await uploadResponse.json();
                imageUrl = (data && data.path) ? data.path : DEFAULT_CAR_IMAGE;
            }
        } catch (uploadErr) {
            console.error(uploadErr);
            uploadNote = 'Connexion au serveur impossible pour l’upload. Lancez le serveur (node server.js) et ouvrez l’admin via http://localhost:3000/admin. Image par défaut utilisée pour enregistrer la voiture.';
            imageUrl = DEFAULT_CAR_IMAGE;
        }
    } else if (editingCarId) {
        imageUrl = editingCarImageUrl;
    } else {
        imageUrl = DEFAULT_CAR_IMAGE;
    }

    const carData = {
        name: document.getElementById('car-name-admin').value,
        price: parseInt(document.getElementById('car-price-admin').value, 10),
        category: document.getElementById('car-category-admin').value,
        description: document.getElementById('car-description-admin').value,
        image: imageUrl
    };

    try {
        const token = localStorage.getItem('adminToken') || 'admin-token-secure';
        const method = editingCarId ? 'PUT' : 'POST';
        const endpoint = editingCarId ? `/api/cars/${editingCarId}` : '/api/cars';

        const response = await fetch(apiUrl(endpoint), {
            method,
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(carData)
        });

        if (!response.ok) throw new Error(editingCarId ? 'Erreur mise à jour' : 'Erreur ajout');
        const wasEditing = Boolean(editingCarId);
        resetAdminForm();
        await loadCars();
        let msg = wasEditing ? 'Voiture modifiée avec succès !' : 'Voiture ajoutée avec succès !';
        if (uploadNote) msg += '\n\n' + uploadNote;
        alert(msg);
    } catch (error) {
        console.error(error);
        alert(editingCarId ? 'Impossible de modifier la voiture.' : 'Impossible d\'ajouter la voiture.');
    }
});

async function loadCarts() {
    if (!cartList) return;
    try {
        const token = localStorage.getItem('adminToken') || 'admin-token-secure';
        const response = await fetch(apiUrl('/api/carts'), {
            headers: { Authorization: `Bearer ${token}` }
        });
        if (!response.ok) throw new Error('Erreur paniers');
        const carts = await response.json();
        if (!Array.isArray(carts)) throw new Error('Réponse invalide');

        const sorted = [...carts].sort((a, b) => {
            const ta = new Date(b.updatedAt || b.createdAt || 0).getTime();
            const tb = new Date(a.updatedAt || a.createdAt || 0).getTime();
            return ta - tb;
        });

        if (sorted.length === 0) {
            cartList.innerHTML = '<div>Aucun panier enregistré pour le moment. Les visiteurs apparaîtront ici après avoir ajouté une voiture au panier (site servi via le serveur Node).</div>';
            return;
        }

        const fmt = (n) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', minimumFractionDigits: 0 }).format(Number(n) || 0);

        cartList.innerHTML = sorted.map((c) => {
            const items = Array.isArray(c.items) ? c.items : [];
            const lines = items.map((i) => {
                const q = i.quantity ?? i.qty ?? 1;
                return `<li>${escapeHtml(String(i.name || ''))} — ${q} × ${fmt(i.price)}</li>`;
            }).join('');
            const when = c.updatedAt || c.createdAt;
            return `
            <div style="border:1px solid var(--border-color); padding:0.8rem; margin-bottom:0.7rem; background:rgba(255,255,255,0.05); border-radius:8px;">
                <div><strong>Panier #${c.id}</strong>${c.clientId ? ` <span style="opacity:0.85;">(${escapeHtml(String(c.clientId))})</span>` : ''}</div>
                <div><strong>Client :</strong> ${escapeHtml(String(c.customerName || '—'))}</div>
                <div><strong>Tél. / Email :</strong> ${escapeHtml(String(c.customerPhone || '—'))} / ${escapeHtml(String(c.customerEmail || '—'))}</div>
                <div><strong>Dernière activité :</strong> ${when ? new Date(when).toLocaleString('fr-FR') : '—'}</div>
                <div><strong>Total panier :</strong> ${fmt(c.total)}</div>
                <div><strong>Articles :</strong></div>
                <ul style="margin:0.4rem 0 0 1.2rem;">${lines || '<li>(vide)</li>'}</ul>
            </div>`;
        }).join('');
    } catch (error) {
        console.error(error);
        cartList.innerHTML = '<div>Impossible de charger les paniers (vérifiez la connexion et que vous êtes bien connecté en admin).</div>';
    }
}

function escapeHtml(s) {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function loadOrders() {
    try {
        const response = await fetch(apiUrl('/api/orders'));
        if (!response.ok) throw new Error('Erreur commandes');
        const orders = await response.json();
        if (!Array.isArray(orders)) throw new Error('Réponse invalide');

        if (orders.length === 0) {
            orderList.innerHTML = '<div>Aucune commande pour le moment.</div>';
            return;
        }

        const fmt = (n) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', minimumFractionDigits: 0 }).format(Number(n) || 0);

        orderList.innerHTML = orders.map(order => {
            const items = Array.isArray(order.items) ? order.items : [];
            const ul = items.map(i => {
                const q = i.qty ?? i.quantity ?? 1;
                return `<li>${escapeHtml(String(i.name || ''))} — ${q} × ${fmt(i.price)}</li>`;
            }).join('');
            const created = order.createdAt ? new Date(order.createdAt).toLocaleString('fr-FR') : '—';
            return `
            <div style="border:1px solid var(--border-color); padding:0.8rem; margin-bottom:0.7rem; background:rgba(255,255,255,0.05); border-radius:8px;">
                <div><strong>Commande #${order.id}</strong> — ${created}</div>
                <div><strong>Client :</strong> ${escapeHtml(String(order.customerName || 'Anonyme'))}</div>
                <div><strong>Total :</strong> ${fmt(order.total)}</div>
                <div><strong>Produits :</strong></div>
                <ul style="margin:0.4rem 0 0 1.2rem;">${ul || '<li>(aucun détail)</li>'}</ul>
            </div>`;
        }).join('');
    } catch (error) {
        console.error(error);
        orderList.innerHTML = '<div>Impossible de charger les commandes.</div>';
    }
}

// Actualiser paniers et commandes toutes les 10s
setInterval(() => {
    if (adminDashboard.style.display !== 'none') {
        loadCarts();
        loadOrders();
    }
}, 10000);
