// =================================================================
// #region CONFIGURACIÓN Y ESTADO INICIAL
// =================================================================

// Es CRÍTICO que si ya existía una versión anterior (1, 2, 3 o 4) 
// se ELIMINE la DB del navegador para forzar el Upgrade a 5.
const DB_NAME = 'BusinessAppDB';
const DB_VERSION = 5; // <-- Aseguramos la versión 5 para un nuevo inicio.

let dbInstance = null;
let state = {
    isAuthenticated: false,
    currentUser: null,       
    businessInfo: null,
    cashRegister: null,
    currentCart: [], 
    currentPaymentMethod: 'Efectivo',
    inventoryList: [],       
    categoriesList: [],      
    invoiceCounter: 1,       
    isCashierOpen: false,    
    editingProductId: null,  
    editingUserId: null,     
    salesList: [], 
    cashHistoryList: [], 
    cashPeriods: [],
    usersList: []
};

const initialData = {
    users: [{ 
        id: 1, 
        username: "admin", 
        password: "123", 
        role: "admin", 
        permissions: {
             'pos-section': true,
             'inventory-section': true,
             'cash-section': true,
             'reports-section': true,
             'admin-section': true 
        } 
    }],
    businessInfo: { 
        id: 1, 
        businessName: "Mi Tienda Express", 
        ownerName: "Admin Propietario",
        location: "Dirección de la Tienda, Managua", // NUEVO
        phone: "8888-8888", // NUEVO
        taxId: "J0000000000000", // NUEVO
        slogan: "El mejor lugar para comprar" // NUEVO
    },
    cashRegister: {
        id: 1,
        isOpen: false,
        initialBalance: 0,
        currentBalance: 0,
        lastOpenDate: null,
        user: null,
        currentPeriodId: null
    },
    invoiceCounter: {
        id: 1,
        count: 1
    },
    categories: [ 
        { name: "General" },
        { name: "Electrónica" },
        { name: "Alimentos" }
    ]
};

// =================================================================
// #region SELECTORES DE ELEMENTOS HTML
// =================================================================

// Selectores CRÍTICOS
const appContainer = document.getElementById('app-container');
const loginSection = document.getElementById('login-section');
const loginForm = document.getElementById('login-form');
const logoutBtn = document.getElementById('logout-btn'); 
const navLinks = document.querySelectorAll('.sidebar-nav a');

// POS
const salesSearchInput = document.getElementById('sales-search-product');
const salesProductList = document.getElementById('sales-product-list');
const cartItemsList = document.getElementById('cart-items-list');
const cartTotalAmount = document.getElementById('cart-total-amount');
const paymentMethodSelect = document.getElementById('payment-method');
const finalizeSaleBtn = document.getElementById('finalize-sale-btn');

// Inventario
const productForm = document.getElementById('product-form');
const inventorySearchInput = document.getElementById('inventory-search-input');
const inventoryTableBody = document.getElementById('inventory-table-body');
const exportInventoryBtn = document.getElementById('export-inventory-btn'); 
const addCategoryBtn = document.getElementById('add-category-btn');
const inventoryFilterCategory = document.getElementById('inventory-filter-category');
const inventoryFilterLowStock = document.getElementById('inventory-filter-lowstock');
const categoryModal = document.getElementById('category-modal');
const closeCategoryModalBtn = document.getElementById('close-category-modal');
const categoryForm = document.getElementById('category-form');
const categoryListContainer = document.getElementById('category-list-container');


// Caja 
const cashStatusBox = document.getElementById('cash-status-box');
const cashHistoryTableBody = document.getElementById('cash-history-table-body');
const cashControlPanel = document.getElementById('cash-control-panel'); 

// Reportes
const salesReportsTableBody = document.getElementById('sales-reports-table-body');
const reportsTotalSales = document.getElementById('reports-total-sales');
const reportsTotalCost = document.getElementById('reports-total-cost');
const reportsTotalProfit = document.getElementById('reports-total-profit');
const reportCashPeriodSelect = document.getElementById('report-cash-period');

// Admin - Usuarios
const userForm = document.getElementById('user-form');
const userTableBody = document.getElementById('user-table-body');
const resetDbBtn = document.getElementById('reset-db-btn'); 
const userPermissionsFieldset = document.getElementById('user-permissions-fieldset'); // NUEVO
const userRoleSelect = document.getElementById('user-role'); // NUEVO

// Admin - Datos de la Tienda (NUEVO)
const businessInfoForm = document.getElementById('business-info-form');
const businessNameInput = document.getElementById('business-name-input');
const businessLocationInput = document.getElementById('business-location-input');
const businessPhoneInput = document.getElementById('business-phone-input');
const businessTaxIdInput = document.getElementById('business-tax-id-input');
const businessSloganInput = document.getElementById('business-slogan-input');


// =================================================================
// #region CORE - IndexedDB
// =================================================================

/**
 * Obtiene una transacción de IndexedDB.
 */
const getTransaction = (storeNames, mode) => {
    if (!dbInstance) throw new Error("Base de datos no inicializada.");
    const names = Array.isArray(storeNames) ? storeNames : [storeNames];
    return dbInstance.transaction(names, mode);
};

/**
 * Convierte una IDBRequest en una Promise.
 */
const IDBRequest = (request) => {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = (e) => reject(e);
    });
};

/**
 * Guarda o actualiza un objeto en un almacén.
 */
const putStoreObject = (storeName, object, key = undefined) => {
    return new Promise(async (resolve, reject) => {
        try {
            const transaction = getTransaction(storeName, 'readwrite'); 
            const store = transaction.objectStore(storeName);
            const request = store.put(object, key); 

            request.onsuccess = () => {
                 if (store.keyPath === 'id' && store.autoIncrement && !object.id) {
                     object.id = request.result; 
                 }
                 resolve(object);
            };
            request.onerror = (e) => reject(e);
        } catch (error) { reject(error); }
    });
};

/**
 * Obtiene un objeto por su clave.
 */
const getStoreObject = (storeName, key) => {
    return new Promise(async (resolve, reject) => {
        try {
            const transaction = getTransaction(storeName, 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.get(key);
            resolve(await IDBRequest(request));
        } catch (error) { reject(error); }
    });
};

/**
 * Obtiene todos los objetos de un almacén.
 */
const getAllStoreObjects = (storeName) => {
    return new Promise(async (resolve, reject) => {
        try {
            const transaction = getTransaction(storeName, 'readonly'); 
            const store = transaction.objectStore(storeName);
            const request = store.getAll();
            resolve(await IDBRequest(request));
        } catch (error) { reject(error); }
    });
};

/**
 * Elimina un objeto por su clave.
 */
const deleteStoreObject = (storeName, key) => {
    return new Promise(async (resolve, reject) => {
        try {
            const transaction = getTransaction(storeName, 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.delete(key);
            transaction.oncomplete = () => resolve(true);
            transaction.onerror = (e) => reject(e);
        } catch (error) { reject(error); }
    });
};

/**
 * Busca por índice.
 */
const getObjectByIndex = (storeName, indexName, key) => {
     return new Promise(async (resolve, reject) => {
        try {
            const transaction = getTransaction(storeName, 'readonly');
            const store = transaction.objectStore(storeName);
            const index = store.index(indexName);
            const request = index.get(key);
            request.onsuccess = () => resolve(request.result);
            request.onerror = (e) => reject(e);
        } catch (error) { reject(error); }
    });
};

/**
 * Abre la base de datos y maneja el proceso de actualización (upgrade).
 */
const openBusinessDB = () => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = (event) => {
            console.error("Error al abrir la DB:", event.target.error);
            reject(new Error("No se pudo conectar a la base de datos local.")); 
        };

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            const oldVersion = event.oldVersion;

            // Definición de almacenes e índices
            const storeConfigs = [
                { name: 'inventory', options: { keyPath: 'id', autoIncrement: true }, indexes: ['barcode', 'name', 'category'] },
                { name: 'sales', options: { keyPath: 'id', autoIncrement: true }, indexes: ['date', 'periodId'] },
                { name: 'cashHistory', options: { keyPath: 'id', autoIncrement: true } }, 
                { name: 'businessInfo', options: { keyPath: 'id' } },
                { name: 'cashRegister', options: { keyPath: 'id' } },
                { name: 'invoiceCounter', options: { keyPath: 'id' } },
                { name: 'users', options: { keyPath: 'id', autoIncrement: true }, indexes: ['username'] },
                { name: 'categories', options: { keyPath: 'name' } }, 
                { name: 'cashPeriods', options: { keyPath: 'id', autoIncrement: true }, indexes: ['openDate', 'closeDate'] } 
            ];
            
            storeConfigs.forEach(config => {
                let store;
                if (!db.objectStoreNames.contains(config.name)) {
                    store = db.createObjectStore(config.name, config.options);
                } else {
                    store = event.target.transaction.objectStore(config.name);
                }

                if (config.indexes) {
                    config.indexes.forEach(indexName => {
                        if (!store.indexNames.contains(indexName)) {
                            const unique = indexName === 'barcode' || indexName === 'username';
                            store.createIndex(indexName, indexName, { unique });
                        }
                    });
                }
            });

            // Inserción de datos iniciales (Solo si es la primera vez o una actualización mayor)
            if (oldVersion < 5) {
                const transaction = event.target.transaction;
                
                transaction.objectStore('businessInfo').put(initialData.businessInfo);
                transaction.objectStore('cashRegister').put(initialData.cashRegister);
                transaction.objectStore('invoiceCounter').put(initialData.invoiceCounter);
                
                const usersStore = transaction.objectStore('users');
                // Usamos openCursor para verificar si ya existe el admin antes de agregarlo
                usersStore.openCursor().onsuccess = function(e) {
                     const cursor = e.target.result;
                     if (!cursor) { 
                         usersStore.add(initialData.users[0]);
                     }
                };

                const categoriesStore = transaction.objectStore('categories');
                initialData.categories.forEach(cat => categoriesStore.put(cat));
            }
        };

        request.onsuccess = (event) => {
            dbInstance = event.target.result;
            resolve(dbInstance);
        };
    });
};

/**
 * Elimina toda la base de datos IndexedDB.
 */
const deleteBusinessDB = () => {
    return new Promise((resolve, reject) => {
        if (dbInstance) {
            dbInstance.close();
            dbInstance = null;
        }
        
        const request = indexedDB.deleteDatabase(DB_NAME);
        
        request.onsuccess = () => resolve(true);
        request.onerror = (e) => reject(new Error("Fallo al eliminar la base de datos."));
        request.onblocked = () => reject(new Error("Borrado bloqueado: Cierre todas las pestañas y reintente."));
    });
};

/**
 * Carga todos los datos necesarios al inicio de la sesión.
 */
const loadInitialData = async () => {
    try {
        state.businessInfo = await getStoreObject('businessInfo', 1);
        state.cashRegister = await getStoreObject('cashRegister', 1);
        state.invoiceCounter = (await getStoreObject('invoiceCounter', 1)).count;

        state.inventoryList = await getAllStoreObjects('inventory');
        state.categoriesList = await getAllStoreObjects('categories');
        state.salesList = await getAllStoreObjects('sales');
        state.cashHistoryList = await getAllStoreObjects('cashHistory');
        state.cashPeriods = await getAllStoreObjects('cashPeriods');
        state.usersList = await getAllStoreObjects('users');
        
        state.isCashierOpen = state.cashRegister && state.cashRegister.isOpen;

        if (!state.isCashierOpen) {
            state.currentCart = [];
            updateCartUI();
        }

    } catch (error) {
        console.error("Error al cargar datos iniciales:", error);
        throw new Error("Fallo al cargar la información inicial de la aplicación.");
    }
};


// =================================================================
// #region UTILIDADES Y FORMATO
// =================================================================

/**
 * Formatea un número como moneda en Córdobas (Nicaragua).
 */
const formatCurrency = (amount) => {
    const formatter = new Intl.NumberFormat('ni-NI', {
        style: 'currency',
        currency: 'NIO',
        minimumFractionDigits: 2,
    });
    // Reemplaza 'NIO' por 'C$' y ajusta el espacio
    return formatter.format(amount).replace('NIO', 'C$').replace('C$', 'C$ ');
};

/**
 * Formatea una fecha.
 */
const formatDate = (dateString, includeTime = false) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    const options = {
        day: '2-digit', month: '2-digit', year: 'numeric'
    };
    if (includeTime) {
        options.hour = '2-digit'; options.minute = '2-digit'; 
    }
    return date.toLocaleDateString('es-NI', options) + (includeTime ? ' ' + date.toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' }) : '');
};

const updateDateTimeDisplay = () => {
    const now = new Date();
    const dateStr = now.toLocaleDateString('es-NI', { weekday: 'short', day: '2-digit', month: 'short' });
    const timeStr = now.toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

    const currentDateDisplay = document.getElementById('current-date');
    const currentTimeDisplay = document.getElementById('current-time');
    
    if(currentDateDisplay) currentDateDisplay.textContent = dateStr;
    if(currentTimeDisplay) currentTimeDisplay.textContent = timeStr;
};

/**
 * Muestra una alerta profesional (SweetAlert2) de tipo toast.
 */
const showAlert = (title, message, icon) => {
    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: title,
            html: message,
            icon: icon,
            toast: true,
            position: 'top-end',
            showConfirmButton: false,
            timer: 4000,
            timerProgressBar: true
        });
    } else {
        console.warn(`Alerta: ${title} - ${message}`);
        alert(`${title}: ${message}`);
    }
};

/**
 * Muestra una sección y actualiza la navegación.
 */
const showSection = (sectionId) => {
    document.querySelectorAll('.content-section').forEach(section => {
        section.classList.add('hidden');
    });

    const targetSection = document.getElementById(sectionId);
    if (targetSection) {
        targetSection.classList.remove('hidden');
    }

    document.querySelectorAll('.sidebar-nav a').forEach(link => {
        if (link.dataset.section === sectionId) {
            link.classList.add('active');
        } else {
            link.classList.remove('active');
        }
    });

    // Recarga componentes específicos
    if (sectionId === 'cash-section') {
        renderCashStatus();
        renderCashHistory(); 
    }
    if (sectionId === 'inventory-section') renderInventory();
    if (sectionId === 'reports-section') {
        renderReportControls();
        renderReports(); 
    }
    if (sectionId === 'pos-section') {
         renderPOSProductList(salesSearchInput.value); 
         updateCartUI();
    }
    if (sectionId === 'admin-section') {
        renderUserManagement();
        renderBusinessInfoForm(); // NUEVO: Llenar form de tienda
        togglePermissionsFieldset(); // NUEVO: Ajustar checklist
    }
    
    // Asegura que el modal de categorías esté cerrado
    if (categoryModal) categoryModal.classList.add('hidden'); 
};


// =================================================================
// #region AUTENTICACIÓN Y ROLES
// =================================================================

const handleLogin = async (e) => {
    e.preventDefault();
    const username = document.getElementById('login-username').value;
    const password = document.getElementById('login-password').value;

    try {
        const user = await getObjectByIndex('users', 'username', username);

        if (user && user.password === password) {
            state.isAuthenticated = true;
            state.currentUser = user;
            
            await loadInitialData(); 
            
            initializeAppUI(); 
            showSection('pos-section'); 
            showAlert('Bienvenido', `Sesión iniciada como **${user.role.toUpperCase()}**.`, 'success');
            loginForm.reset();
            appContainer.classList.remove('hidden');
            loginSection.classList.add('hidden');
        } else {
            showAlert('Acceso Denegado', 'Credenciales incorrectas.', 'error');
        }
    } catch (error) {
        console.error("Error de login:", error);
        showAlert('Error', 'No se pudo verificar la conexión con la base de datos. Es posible que deba limpiarla.', 'error');
    }
};

const handleLogout = () => {
    state.isAuthenticated = false;
    state.currentUser = null;
    
    if (appContainer) appContainer.classList.add('hidden');
    if (loginSection) loginSection.classList.remove('hidden');
    
    showAlert('Sesión Cerrada', 'Has cerrado la sesión.', 'info');
    showSection('login-section');
};

const applyPermissions = () => {
    const user = state.currentUser;
    const permissions = user ? user.permissions : {};

    navLinks.forEach(link => {
        const sectionId = link.dataset.section;
        
        if (permissions[sectionId]) {
            link.classList.remove('hidden');
        } else {
            link.classList.add('hidden');
        }
    });
};


// =================================================================
// #region GESTIÓN DE USUARIOS (ADMIN)
// =================================================================

/**
 * (NUEVO) Habilita/Deshabilita el checklist de permisos según el rol.
 */
const togglePermissionsFieldset = () => {
    if (!userRoleSelect || !userPermissionsFieldset) return;
    
    const role = userRoleSelect.value;

    if (role === 'admin') {
        userPermissionsFieldset.disabled = true;
        // Marcar todos los permisos para admin
        userPermissionsFieldset.querySelectorAll('input[type="checkbox"]').forEach(chk => {
            chk.checked = true;
        });
    } else {
        userPermissionsFieldset.disabled = false;
        // No desmarcamos, para que 'handleEditUser' pueda poblarlos
    }
};


const resetUserForm = () => {
    if (userForm) userForm.reset();
    const submitBtn = document.getElementById('user-submit-btn');
    if (submitBtn) submitBtn.textContent = 'Crear Nuevo Usuario';
    state.editingUserId = null;
    const passwordInput = document.getElementById('user-password');
    if (passwordInput) passwordInput.setAttribute('required', 'required');
    
    // NUEVO: Limpiar checklist y correr lógica de habilitado/deshabilitado
    if (userPermissionsFieldset) {
        userPermissionsFieldset.querySelectorAll('input[type="checkbox"]').forEach(chk => {
            chk.checked = false; // Desmarcar todos
        });
    }
    togglePermissionsFieldset();
};

window.resetUserForm = resetUserForm; // Exportar al scope global para el onclick en index.html

const handleEditUser = (id) => {
    const user = state.usersList.find(u => u.id === id);
    if (!user) return;

    state.editingUserId = id;
    
    document.getElementById('user-username').value = user.username;
    document.getElementById('user-role').value = user.role;
    document.getElementById('user-password').value = ''; 
    document.getElementById('user-password').removeAttribute('required'); 
    document.getElementById('user-submit-btn').textContent = 'Guardar Cambios';
    
    // NUEVO: Poblar el checklist de permisos
    const permissions = user.permissions || {};
    if (userPermissionsFieldset) {
        userPermissionsFieldset.querySelectorAll('input[type="checkbox"]').forEach(chk => {
            chk.checked = permissions[chk.dataset.permission] === true;
        });
    }
    
    // NUEVO: Ajustar el fieldset (lo deshabilitará si es admin)
    togglePermissionsFieldset(); 

    showAlert('Editando Usuario', `Modificando usuario: **${user.username}**`, 'info');
};

const handleDeleteUser = async (id) => {
    const user = state.usersList.find(u => u.id === id);
    if (!user) return;

    if (user.id === state.currentUser.id) {
         showAlert('Error', 'No puedes eliminar tu propia cuenta mientras está activa.', 'error');
         return;
    }

    const result = await Swal.fire({
        title: '¿Eliminar Usuario?',
        text: `¿Estás seguro de que quieres eliminar la cuenta de "${user.username}"?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sí, Eliminar'
    });

    if (result.isConfirmed) {
        try {
            await deleteStoreObject('users', id);
            await loadInitialData(); 
            renderUserManagement();
            showAlert('Borrado', 'Usuario eliminado con éxito.', 'success');
        } catch (error) {
            showAlert('Error', 'No se pudo eliminar el usuario.', 'error');
        }
    }
};

const renderUserManagement = () => {
    if (!userTableBody) return;
    userTableBody.innerHTML = '';
    
    if (state.usersList.length === 0) {
         userTableBody.innerHTML = '<tr><td colspan="4" style="text-align:center;">No hay usuarios registrados.</td></tr>';
         return;
    }
    
    state.usersList.forEach(u => {
        const row = document.createElement('tr');
        const roleDisplay = u.role === 'admin' ? '<span class="text-danger">ADMIN</span>' : 'OPERADOR';
        const isCurrent = u.id === state.currentUser.id;
        
        row.innerHTML = `
            <td>#${u.id}</td>
            <td>${u.username} ${isCurrent ? '**(Tú)**' : ''}</td>
            <td>${roleDisplay}</td>
            <td style="text-align: right;">
                <button onclick="handleEditUser(${u.id})" class="btn-primary small-btn">Editar</button>
                <button onclick="handleDeleteUser(${u.id})" class="btn-danger small-btn" ${isCurrent ? 'disabled' : ''}>Eliminar</button>
            </td>
        `;
        userTableBody.appendChild(row);
    });

    resetUserForm();
    togglePermissionsFieldset(); // Asegurar estado correcto del checklist
};

const handleUserSubmit = async (e) => {
    e.preventDefault();

    const isEditing = state.editingUserId !== null;
    const submitBtn = document.getElementById('user-submit-btn');
    submitBtn.disabled = true;

    const newUsername = document.getElementById('user-username').value.trim();
    const newPassword = document.getElementById('user-password').value.trim();
    const newRole = document.getElementById('user-role').value;
    
    if (!isEditing && !newPassword) {
         showAlert('Error', 'La contraseña es requerida para un nuevo usuario.', 'error');
         submitBtn.disabled = false;
         return;
    }

    const existingByUsername = state.usersList.find(u => u.username === newUsername && u.id !== state.editingUserId);
    if (existingByUsername) {
        showAlert('Error', `El nombre de usuario **${newUsername}** ya está en uso.`, 'error');
        submitBtn.disabled = false;
        return;
    }

    // NUEVO: Leer permisos desde el checklist
    let permissions;
    if (newRole === 'admin') {
        // Admin siempre tiene todos los permisos
        permissions = initialData.users[0].permissions;
    } else {
        // Operador obtiene permisos del checklist
        permissions = {};
        if (userPermissionsFieldset) {
            userPermissionsFieldset.querySelectorAll('input[type="checkbox"]').forEach(chk => {
                permissions[chk.dataset.permission] = chk.checked;
            });
        }
    }
    
    let userData;

    if (isEditing) {
        const existingUser = state.usersList.find(u => u.id === state.editingUserId);
        userData = { 
            id: state.editingUserId,
            username: newUsername,
            role: newRole,
            permissions: permissions, // Usar permisos del checklist
            password: newPassword || existingUser.password 
        };
    } else {
        userData = {
            username: newUsername,
            password: newPassword,
            role: newRole,
            permissions: permissions // Usar permisos del checklist
        };
    }

    try {
        await putStoreObject('users', userData);
        await loadInitialData(); 
        renderUserManagement();
        resetUserForm();
        submitBtn.disabled = false;
        showAlert('Éxito', `Usuario **${newUsername}** ${isEditing ? 'actualizado' : 'creado'} con éxito.`, 'success');

    } catch (error) {
        console.error("Error al guardar usuario:", error);
        showAlert('Error', 'No se pudo guardar el usuario en la base de datos.', 'error');
        submitBtn.disabled = false;
    }
};

window.handleEditUser = handleEditUser; 
window.handleDeleteUser = handleDeleteUser; 

// =================================================================
// #region GESTIÓN DATOS DE LA TIENDA (ADMIN - NUEVO)
// =================================================================

/**
 * (NUEVO) Guarda los datos actualizados de la tienda.
 */
const handleBusinessInfoSubmit = async (e) => {
    e.preventDefault();
    const newData = {
        id: 1, // Siempre es el ID 1
        businessName: businessNameInput.value.trim(),
        location: businessLocationInput.value.trim(),
        phone: businessPhoneInput.value.trim(),
        taxId: businessTaxIdInput.value.trim(),
        slogan: businessSloganInput.value.trim(),
        ownerName: state.businessInfo.ownerName // Mantenemos el ownerName original (no está en el form)
    };

    try {
        await putStoreObject('businessInfo', newData);
        state.businessInfo = newData; // Actualizar estado local
        initializeAppUI(); // Actualizar UI (ej. nombre en sidebar)
        showAlert('Éxito', 'Los datos de la tienda se han actualizado.', 'success');
    } catch (error) {
        console.error("Error al guardar datos de la tienda:", error);
        showAlert('Error', 'No se pudo guardar la información de la tienda.', 'error');
    }
};

/**
 * (NUEVO) Rellena el formulario de datos de la tienda con la info actual.
 */
const renderBusinessInfoForm = () => {
    if (!state.businessInfo) return;
    if (businessNameInput) businessNameInput.value = state.businessInfo.businessName || '';
    if (businessLocationInput) businessLocationInput.value = state.businessInfo.location || '';
    if (businessPhoneInput) businessPhoneInput.value = state.businessInfo.phone || '';
    if (businessTaxIdInput) businessTaxIdInput.value = state.businessInfo.taxId || '';
    if (businessSloganInput) businessSloganInput.value = state.businessInfo.slogan || '';
};


// =================================================================
// #region GESTIÓN DE CATEGORÍAS
// =================================================================

const handleShowCategoryModal = () => {
    renderCategoryList();
    categoryModal.classList.remove('hidden');
};

const handleCloseCategoryModal = () => {
    categoryModal.classList.add('hidden');
};

const handleCategorySubmit = async (e) => {
    e.preventDefault();
    const nameInput = document.getElementById('category-name');
    const categoryName = nameInput.value.trim();

    if (!categoryName) {
        showAlert('Error', 'El nombre de la categoría no puede estar vacío.', 'error');
        return;
    }

    try {
        await putStoreObject('categories', { name: categoryName }); 
        await loadInitialData(); 
        renderCategorySelects(state.categoriesList);
        renderCategoryList(); 
        nameInput.value = '';
        showAlert('Éxito', `Categoría '${categoryName}' guardada.`, 'success');
    } catch (error) {
        console.error("Error al guardar categoría:", error);
        showAlert('Error', 'No se pudo guardar la categoría. Puede que ya exista.', 'error');
    }
};

const handleDeleteCategory = async (categoryName) => {
    const result = await Swal.fire({
        title: '¿Eliminar Categoría?',
        text: `¿Estás seguro de que quieres eliminar la categoría "${categoryName}"?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sí, Eliminar'
    });

    if (result.isConfirmed) {
        try {
            await deleteStoreObject('categories', categoryName);
            await loadInitialData();
            renderCategorySelects(state.categoriesList);
            renderCategoryList();
            showAlert('Borrada', 'Categoría eliminada.', 'success');
        } catch (error) {
            showAlert('Error', 'No se pudo eliminar la categoría.', 'error');
        }
    }
};

const renderCategoryList = () => {
    if (!categoryListContainer) return;

    categoryListContainer.innerHTML = '';
    
    if (state.categoriesList.length === 0) {
        categoryListContainer.innerHTML = '<p class="text-light">No hay categorías definidas.</p>';
        return;
    }

    state.categoriesList.forEach(cat => {
        const div = document.createElement('div');
        div.className = 'category-item';
        div.innerHTML = `
            <span>${cat.name}</span>
            <button class="btn-danger small-btn" onclick="handleDeleteCategory('${cat.name.replace(/'/g, "\\'")}')">❌</button>
        `;
        categoryListContainer.appendChild(div);
    });
};

const renderCategorySelects = (categories) => {
    const selects = document.querySelectorAll('#product-category, #inventory-filter-category');
    
    selects.forEach(select => {
        const currentSelected = select.value;
        select.innerHTML = ''; 

        if (select.id === 'inventory-filter-category') {
             const defaultOption = document.createElement('option');
             defaultOption.value = '';
             defaultOption.textContent = 'Todas las Categorías';
             select.appendChild(defaultOption);
        }

        categories.forEach(cat => {
            const option = document.createElement('option');
            option.value = cat.name;
            option.textContent = cat.name;
            select.appendChild(option);
        });

        if (select.querySelector(`option[value="${currentSelected}"]`)) {
            select.value = currentSelected;
        } else if (select.id === 'product-category' && categories.length > 0) {
             select.value = categories[0].name;
        }
    });
};

window.handleDeleteCategory = handleDeleteCategory;

// =================================================================
// #region GESTIÓN DE CAJA
// =================================================================

/**
 * Registra un movimiento de caja.
 */
const logCashMovement = async (type, amount, description, periodId = null) => {
    const movement = {
        timestamp: new Date().toISOString(),
        type: type, // 'APERTURA', 'VENTA', 'CIERRE'
        amount: amount,
        description: description,
        user: state.currentUser.username,
        periodId: periodId || state.cashRegister?.currentPeriodId 
    };
    try {
        await putStoreObject('cashHistory', movement);
    } catch (error) {
        console.error("Error al loggear movimiento de caja:", error);
    }
};

/**
 * Abre un nuevo periodo de caja.
 */
const handleCashierOpen = async (e) => {
    e.preventDefault();
    const balance = parseFloat(e.target.querySelector('#cash-initial-balance').value);

    if (isNaN(balance) || balance < 0) {
        showAlert('Error', 'Ingrese un saldo inicial válido.', 'error');
        return;
    }
    
    const newPeriod = {
        user: state.currentUser.username,
        openDate: new Date().toISOString(),
        initialBalance: balance,
        currentBalance: balance, 
        closeDate: null,
        finalCount: null,
        difference: null,
        isClosed: false
    };
    const savedPeriod = await putStoreObject('cashPeriods', newPeriod);
    
    const newCashRegister = { 
        id: 1, 
        isOpen: true, 
        initialBalance: balance,
        currentBalance: balance,
        lastOpenDate: newPeriod.openDate,
        user: state.currentUser.username,
        currentPeriodId: savedPeriod.id 
    };
    try {
        await putStoreObject('cashRegister', newCashRegister);
        await logCashMovement('APERTURA', balance, `Apertura de caja con saldo inicial. Periodo #${savedPeriod.id}`, savedPeriod.id);
        
        state.cashRegister = newCashRegister;
        await loadInitialData(); 
        renderCashStatus();
        renderCashHistory(); 
        showAlert('Caja Abierta', `Caja abierta con ${formatCurrency(balance)}. Periodo #${savedPeriod.id}`, 'success');
    } catch (error) {
        console.error("Error al abrir caja:", error);
        showAlert('Error', 'No se pudo abrir la caja.', 'error');
    }
};

/**
 * Cierra el periodo de caja actual.
 */
const handleCashierClose = async (e) => {
    e.preventDefault();
    const finalCount = parseFloat(e.target.querySelector('#cash-final-count').value);

    if (isNaN(finalCount) || finalCount < 0) {
        showAlert('Error', 'Ingrese un conteo final válido.', 'error');
        return;
    }
    
    const currentBalance = state.cashRegister.currentBalance;
    const difference = finalCount - currentBalance;
    const periodId = state.cashRegister.currentPeriodId;

    await logCashMovement('CIERRE', finalCount, `Cierre de caja. Conteo final: ${formatCurrency(finalCount)}. Diferencia: ${formatCurrency(difference)}. Periodo #${periodId}`, periodId);
    
    const currentPeriod = await getStoreObject('cashPeriods', periodId);
    if (currentPeriod) {
        currentPeriod.closeDate = new Date().toISOString();
        currentPeriod.finalCount = finalCount;
        currentPeriod.difference = difference;
        currentPeriod.isClosed = true;
        await putStoreObject('cashPeriods', currentPeriod);
    }

    const newCashRegister = { 
        id: 1, 
        isOpen: false, 
        initialBalance: 0, 
        currentBalance: 0,
        lastOpenDate: null, 
        user: state.currentUser.username, 
        currentPeriodId: null 
    };
    try {
        await putStoreObject('cashRegister', newCashRegister);
        
        state.cashRegister = newCashRegister;
        await loadInitialData(); 
        renderCashStatus();
        renderCashHistory(); 
        updateCartUI(); 

        const alertTitle = difference === 0 ? '¡Cuadre Perfecto! 🥳' : (difference > 0 ? '¡Sobrante! 📈' : '¡Faltante! 📉');
        const alertIcon = difference === 0 ? 'success' : (difference > 0 ? 'warning' : 'error');
        const alertText = `
             Periodo de Caja **#${periodId}** cerrado. <br>
             El saldo teórico era de **${formatCurrency(currentBalance)}**. <br>
             El conteo final fue de **${formatCurrency(finalCount)}**. <br><br>
             **DIFERENCIA: ${formatCurrency(difference)}**
        `;
        await Swal.fire({ title: alertTitle, html: alertText, icon: alertIcon, confirmButtonText: 'Entendido' });

    } catch (error) {
        console.error("Error al cerrar caja:", error);
        showAlert('Error', 'No se pudo cerrar la caja.', 'error');
    }
}

/**
 * Renderiza el estado de la caja y los controles de apertura/cierre.
 */
const renderCashStatus = () => {
    const cash = state.cashRegister;
    state.isCashierOpen = cash.isOpen;
    cashStatusBox.classList.remove('open', 'closed');

    if (cash.isOpen) {
        cashStatusBox.classList.add('open');
        cashStatusBox.innerHTML = `
            <h3><span class="material-icons-outlined">lock_open</span> CAJA ABIERTA</h3>
            <p><strong>Periodo:</strong> #${cash.currentPeriodId}</p>
            <p><strong>Abierta por:</strong> ${cash.user}</p>
            <p><strong>Abierta en:</strong> ${formatDate(cash.lastOpenDate, true)}</p>
            <p><strong>Saldo Inicial:</strong> ${formatCurrency(cash.initialBalance)}</p>
            <p style="font-size: 1.5rem; color: white; margin-top: 15px;">
                <strong>SALDO TEÓRICO: ${formatCurrency(cash.currentBalance)}</strong>
            </p>
            <p style="font-size: 0.8rem; color: rgba(255,255,255,0.7); margin-top: 5px;"> 
                (Incluye ventas registradas) 
            </p>
        `;
    } else {
        cashStatusBox.classList.add('closed');
        cashStatusBox.innerHTML = `
            <h3><span class="material-icons-outlined">lock</span> CAJA CERRADA</h3>
            <p>El sistema requiere que la caja esté abierta para registrar ventas.</p>
            <p>Utilice el formulario para abrir un nuevo periodo.</p>
        `;
    }

    if (cashControlPanel) {
        cashControlPanel.innerHTML = `
            <h2>Controles de Caja</h2>
            ${cash.isOpen ? 
                // Formulario de Cierre (Caja Abierta)
                `<div id="cash-close-form-container" class="cash-form">
                    <h4>Cerrar Caja (Periodo #${cash.currentPeriodId})</h4>
                    <form id="cash-close-form">
                        <label for="cash-final-count">Conteo Final (Efectivo)</label>
                        <input type="number" id="cash-final-count" required step="0.01" min="0" value="${cash.currentBalance.toFixed(2)}">
                        <button type="submit" class="btn-danger w-100 mt-2">
                            <span class="material-icons-outlined" style="vertical-align: middle;">lock</span> CERRAR CAJA Y CUADRAR
                        </button>
                    </form>
                </div>`
                : 
                // Formulario de Apertura (Caja Cerrada)
                `<div id="cash-open-form-container" class="cash-form">
                    <h4>Abrir Caja</h4>
                    <form id="cash-open-form">
                        <label for="cash-initial-balance">Saldo Inicial</label>
                        <input type="number" id="cash-initial-balance" required step="0.01" min="0" value="0.00">
                        <button type="submit" class="btn-success w-100 mt-2">
                            <span class="material-icons-outlined" style="vertical-align: middle;">lock_open</span> ABRIR CAJA
                        </button>
                    </form>
                </div>`
            }
        `;

        if (cash.isOpen) {
            document.getElementById('cash-close-form')?.addEventListener('submit', handleCashierClose);
        } else {
            document.getElementById('cash-open-form')?.addEventListener('submit', handleCashierOpen);
        }
    }
};

/**
 * Renderiza el historial de movimientos de caja.
 */
const renderCashHistory = () => {
    if (!cashHistoryTableBody) return;
    cashHistoryTableBody.innerHTML = '';

    const sortedPeriods = state.cashPeriods.sort((a, b) => new Date(b.openDate) - new Date(a.openDate));

    if (sortedPeriods.length === 0) {
        cashHistoryTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No hay periodos de caja registrados.</td></tr>';
        return;
    }

    sortedPeriods.forEach(period => {
        // Mostrar el periodo actual (si está abierto) y todos los cerrados
        if (!period.isClosed && state.cashRegister.currentPeriodId !== period.id) return;

        const isClosed = period.isClosed;
        const diff = period.difference || 0;
        const diffClass = diff === 0 ? 'text-success' : (diff > 0 ? 'text-primary' : 'text-danger');
        const diffText = isClosed ? formatCurrency(diff) : 'N/A';
        const finalCountText = isClosed ? formatCurrency(period.finalCount) : formatCurrency(period.currentBalance) + ' (Teórico)';

        const row = document.createElement('tr');
        row.innerHTML = `
            <td>#${period.id} (${period.user})</td>
            <td>${formatDate(period.openDate, true)}</td>
            <td>${isClosed ? formatDate(period.closeDate, true) : 'Abierta'}</td>
            <td>${formatCurrency(period.initialBalance)}</td>
            <td>${finalCountText}</td>
            <td class="${diffClass}"><strong>${diffText}</strong></td>
        `;
        cashHistoryTableBody.appendChild(row);
    });
};


// =================================================================
// #region GESTIÓN DE INVENTARIO
// =================================================================

/**
 * Muestra el formulario con los datos del producto para editar.
 */
const handleEditProduct = (id) => {
    state.editingProductId = id;
    const product = state.inventoryList.find(p => p.id === id);

    if (product) {
        document.getElementById('product-name').value = product.name;
        document.getElementById('product-barcode').value = product.barcode || '';
        document.getElementById('product-category').value = product.category;
        document.getElementById('product-cost').value = product.cost.toFixed(2);
        document.getElementById('product-sale-price').value = product.salePrice.toFixed(2);
        document.getElementById('product-quantity').value = product.quantity;
        document.getElementById('product-min-stock').value = product.minStock;
        document.getElementById('product-image-url').value = product.imageUrl || '';
        
        document.getElementById('product-submit-btn').textContent = 'Guardar Cambios';
        showAlert('Editando Producto', `Modificando producto #${id}: ${product.name}`, 'info');
    }
};

/**
 * Elimina un producto.
 */
const handleDeleteProduct = async (id) => {
    const product = state.inventoryList.find(p => p.id === id);
    if (!product) return;

    const result = await Swal.fire({
        title: '¿Eliminar Producto?',
        text: `¿Estás seguro de que quieres eliminar "${product.name}" del inventario?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sí, Eliminar'
    });

    if (result.isConfirmed) {
        try {
            await deleteStoreObject('inventory', id);
            await loadInitialData();
            renderInventory();
            renderPOSProductList(salesSearchInput.value);
            showAlert('Borrado', 'Producto eliminado con éxito.', 'success');
        } catch (error) {
            showAlert('Error', 'No se pudo eliminar el producto.', 'error');
        }
    }
};

/**
 * Guarda o actualiza un producto.
 */
const handleProductSubmit = async (e) => {
    e.preventDefault();

    const isEditing = state.editingProductId !== null;
    const submitBtn = document.getElementById('product-submit-btn');
    submitBtn.disabled = true;

    const productData = {
        name: document.getElementById('product-name').value.trim(),
        barcode: document.getElementById('product-barcode').value.trim() || null,
        category: document.getElementById('product-category').value,
        cost: parseFloat(document.getElementById('product-cost').value),
        salePrice: parseFloat(document.getElementById('product-sale-price').value),
        quantity: parseInt(document.getElementById('product-quantity').value),
        minStock: parseInt(document.getElementById('product-min-stock').value),
        imageUrl: document.getElementById('product-image-url').value.trim() || null,
        timesSold: isEditing ? (state.inventoryList.find(p => p.id === state.editingProductId)?.timesSold || 0) : 0
    };

    if (isNaN(productData.cost) || isNaN(productData.salePrice) || isNaN(productData.quantity) || isNaN(productData.minStock)) {
        showAlert('Error de Datos', 'Por favor, revise los campos numéricos.', 'error');
        submitBtn.disabled = false;
        return;
    }
    if (productData.salePrice <= productData.cost) {
         showAlert('Error de Precio', 'El precio de venta debe ser mayor al precio de costo para obtener ganancia.', 'warning');
    }
    
    if (productData.barcode) {
        const existingByBarcode = state.inventoryList.find(p => p.barcode === productData.barcode && p.id !== state.editingProductId);
        if (existingByBarcode) {
            showAlert('Error', `El código de barras ${productData.barcode} ya está en uso por el producto: ${existingByBarcode.name}`, 'error');
            submitBtn.disabled = false;
            return;
        }
    }

    try {
        let savedProduct;
        if (isEditing) {
            savedProduct = { id: state.editingProductId, ...productData };
            await putStoreObject('inventory', savedProduct);
            showAlert('Actualizado', `Producto ${productData.name} actualizado con éxito.`, 'success');
        } else {
            savedProduct = await putStoreObject('inventory', productData); 
            showAlert('Creado', `Producto ${productData.name} creado con éxito. ID: ${savedProduct.id}`, 'success');
        }

        state.editingProductId = null;
        productForm.reset();
        submitBtn.textContent = 'Crear Producto';
        submitBtn.disabled = false;
        
        await loadInitialData();
        renderInventory();
        renderPOSProductList(salesSearchInput.value); 
    } catch (error) {
        console.error("Error al guardar producto:", error);
        showAlert('Error', 'No se pudo guardar el producto en la base de datos.', 'error');
        submitBtn.disabled = false;
    }
};

/**
 * Renderiza la tabla de inventario completa.
 */
const renderInventory = (filteredList = null) => {
    if (!inventoryTableBody) return;
    
    const listToRender = filteredList || state.inventoryList;
    inventoryTableBody.innerHTML = '';
    
    if (listToRender.length === 0) {
        inventoryTableBody.innerHTML = '<tr><td colspan="8" style="text-align:center;">No se encontraron productos.</td></tr>';
        return;
    }
    
    listToRender.forEach(p => {
        const isLowStock = p.quantity <= p.minStock;
        const stockClass = isLowStock ? 'low-stock' : '';

        const row = document.createElement('tr');
        row.className = stockClass;
        row.innerHTML = `
            <td>#${p.id}</td>
            <td>${p.name}</td>
            <td>${p.barcode || 'N/A'}</td>
            <td>${p.category}</td>
            <td>${p.quantity}</td>
            <td>${formatCurrency(p.salePrice)}</td>
            <td>${p.timesSold}</td>
            <td style="text-align: right;">
                <button onclick="handleEditProduct(${p.id})" class="btn-primary small-btn">Editar</button>
                <button onclick="handleDeleteProduct(${p.id})" class="btn-danger small-btn">Eliminar</button>
            </td>
        `;
        inventoryTableBody.appendChild(row);
    });
    
    renderCategorySelects(state.categoriesList);
};

/**
 * Filtra la tabla de inventario por búsqueda, categoría o stock bajo.
 */
const filterInventory = () => {
    const searchTerm = inventorySearchInput.value.toLowerCase().trim();
    const categoryFilter = inventoryFilterCategory.value;
    const isLowStockFilterActive = inventoryFilterLowStock.classList.contains('active');
    
    let filtered = state.inventoryList.filter(p => {
        const matchesSearch = p.name.toLowerCase().includes(searchTerm) || (p.barcode && p.barcode.includes(searchTerm));
        if (!matchesSearch) return false;

        const matchesCategory = !categoryFilter || p.category === categoryFilter;
        if (!matchesCategory) return false;

        const matchesLowStock = !isLowStockFilterActive || p.quantity <= p.minStock;
        if (!matchesLowStock) return false;
        
        return true;
    });

    renderInventory(filtered);
};

const handleToggleLowStockFilter = () => {
     inventoryFilterLowStock.classList.toggle('active');
     filterInventory();
};

window.handleEditProduct = handleEditProduct;
window.handleDeleteProduct = handleDeleteProduct;


// =================================================================
// #region GESTIÓN DE PUNTO DE VENTA (POS)
// =================================================================

/**
 * Renderiza la cuadrícula de productos para el POS.
 */
const renderPOSProductList = (searchTerm = '') => {
    if (!salesProductList) return;
    salesProductList.innerHTML = '';

    const term = searchTerm.toLowerCase().trim();
    
    const listToRender = state.inventoryList.filter(p => 
        (p.name.toLowerCase().includes(term) || (p.barcode && p.barcode.includes(term)))
    );

    if (listToRender.length === 0) {
        salesProductList.innerHTML = '<p class="text-light" style="grid-column: 1 / -1;">No se encontraron productos.</p>';
        return;
    }

    listToRender.forEach(p => {
        const isOutOfStock = p.quantity <= 0;
        const cardClass = isOutOfStock ? 'product-card out-of-stock' : 'product-card';
        
        const card = document.createElement('div');
        card.className = cardClass;
        card.dataset.productId = p.id;
        card.onclick = () => isOutOfStock ? showAlert('Sin Stock', 'Este producto está agotado.', 'warning') : addToCart(p.id);

        card.innerHTML = `
            <img src="${p.imageUrl || 'https://via.placeholder.com/80/007BFF/ffffff?text=Prod'}" alt="${p.name}" onerror="this.src='https://via.placeholder.com/80/007BFF/ffffff?text=Prod'">
            <div class="product-info">
                <span class="product-name" title="${p.name}">${p.name}</span>
                <span class="product-price">${formatCurrency(p.salePrice)}</span>
                <span class="product-stock text-light-sm">Stock: ${p.quantity}</span>
            </div>
        `;
        salesProductList.appendChild(card);
    });
};

/**
 * Añade un producto al carrito.
 */
const addToCart = (productId) => {
    if (!state.isCashierOpen) {
        showAlert('Caja Cerrada', 'Debe abrir la caja para iniciar una venta.', 'error');
        return;
    }

    const product = state.inventoryList.find(p => p.id === productId);
    if (!product || product.quantity <= 0) {
        showAlert('Sin Stock', 'Producto agotado o no encontrado.', 'error');
        return;
    }

    const cartItem = state.currentCart.find(item => item.id === productId);

    if (cartItem) {
        if (cartItem.quantity + 1 > product.quantity) {
            showAlert('Límite de Stock', `Solo hay ${product.quantity} unidades disponibles.`, 'warning');
            return;
        }
        cartItem.quantity++;
        cartItem.subtotal = cartItem.quantity * cartItem.price;
    } else {
        state.currentCart.push({
            id: product.id,
            name: product.name,
            price: product.salePrice,
            cost: product.cost,
            quantity: 1,
            subtotal: product.salePrice
        });
    }

    updateCartUI();
};

/**
 * Remueve un ítem del carrito (o reduce la cantidad).
 */
const removeFromCart = (productId) => {
    const index = state.currentCart.findIndex(item => item.id === productId);
    if (index !== -1) {
        state.currentCart.splice(index, 1);
    }
    updateCartUI();
};

/**
 * Cambia la cantidad de un producto en el carrito.
 */
const updateCartItemQuantity = (productId, newQuantity) => {
    const item = state.currentCart.find(i => i.id === productId);
    if (!item) return;

    const product = state.inventoryList.find(p => p.id === productId);
    const quantity = parseInt(newQuantity);

    if (isNaN(quantity) || quantity <= 0) {
        removeFromCart(productId);
        return;
    }
    
    if (quantity > product.quantity) {
        showAlert('Límite de Stock', `Solo hay ${product.quantity} unidades disponibles para **${item.name}**.`, 'warning');
        item.quantity = product.quantity; 
    } else {
        item.quantity = quantity;
    }
    
    item.subtotal = item.quantity * item.price;

    updateCartUI();
};

window.updateCartItemQuantity = updateCartItemQuantity; // Exportar para uso en HTML

/**
 * Renderiza el carrito de compras.
 */
const updateCartUI = () => {
    if (!cartItemsList || !cartTotalAmount || !finalizeSaleBtn) return;
    
    const total = state.currentCart.reduce((sum, item) => sum + item.subtotal, 0);
    cartTotalAmount.textContent = formatCurrency(total);
    finalizeSaleBtn.disabled = state.currentCart.length === 0 || !state.isCashierOpen;
    
    if (!state.isCashierOpen) {
        cartItemsList.innerHTML = '<p class="text-light" style="text-align: center; margin-top: 20px;">La caja está cerrada. No se pueden registrar ventas.</p>';
        return;
    }
    
    if (state.currentCart.length === 0) {
        cartItemsList.innerHTML = '<p class="text-light" style="text-align: center; margin-top: 20px;">El carrito está vacío. Agregue productos.</p>';
        return;
    }
    
    cartItemsList.innerHTML = `
        <table class="cart-table">
            <thead>
                <tr>
                    <th style="width: 50%;">Producto</th>
                    <th style="width: 20%;">Cant</th>
                    <th style="width: 30%; text-align: right;">Subtotal</th>
                </tr>
            </thead>
            <tbody>
                ${state.currentCart.map(item => `
                    <tr>
                        <td>${item.name} (${formatCurrency(item.price)})</td>
                        <td>
                            <input type="number" 
                                class="small-quantity-input" 
                                min="1" 
                                value="${item.quantity}" 
                                onchange="updateCartItemQuantity(${item.id}, this.value)">
                        </td>
                        <td style="text-align: right;">
                            <strong>${formatCurrency(item.subtotal)}</strong>
                            <button onclick="removeFromCart(${item.id})" class="btn-danger small-btn" style="padding: 2px 5px; margin-left: 5px;">X</button>
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
};


/**
 * Procesa y finaliza la venta.
 */
const handleFinalizeSale = async () => {
    if (state.currentCart.length === 0 || !state.isCashierOpen) return;

    finalizeSaleBtn.disabled = true;

    const totalSale = state.currentCart.reduce((sum, item) => sum + item.subtotal, 0);
    const totalCost = state.currentCart.reduce((sum, item) => sum + (item.cost * item.quantity), 0);
    const totalProfit = totalSale - totalCost;

    const saleRecord = {
        date: new Date().toISOString(),
        items: state.currentCart,
        total: totalSale,
        cost: totalCost,
        profit: totalProfit,
        user: state.currentUser.username,
        paymentMethod: paymentMethodSelect.value,
        periodId: state.cashRegister.currentPeriodId,
        invoiceId: state.invoiceCounter,
    };

    try {
        await putStoreObject('sales', saleRecord);

        for (const item of state.currentCart) {
            const product = state.inventoryList.find(p => p.id === item.id);
            if (product) {
                product.quantity -= item.quantity;
                product.timesSold += item.quantity;
                await putStoreObject('inventory', product);
            }
        }
        
        const nextInvoiceCount = state.invoiceCounter + 1;
        await putStoreObject('invoiceCounter', { id: 1, count: nextInvoiceCount });

        if (saleRecord.paymentMethod === 'Efectivo') {
            state.cashRegister.currentBalance += totalSale;
            await putStoreObject('cashRegister', state.cashRegister);
            await logCashMovement('VENTA', totalSale, `Venta #${saleRecord.invoiceId}. ${saleRecord.items.length} productos.`);
        }
        
        state.currentCart = [];
        await loadInitialData(); 
        updateCartUI();
        renderPOSProductList(salesSearchInput.value);
        renderCashStatus();

        const result = await Swal.fire({
            title: '¡Venta Exitosa! 🎉',
            html: `Factura **#${saleRecord.invoiceId}** completada por **${formatCurrency(totalSale)}** (${saleRecord.paymentMethod}).`,
            icon: 'success',
            showCancelButton: true,
            confirmButtonText: 'Imprimir Recibo',
            cancelButtonText: 'Cerrar'
        });

        if (result.isConfirmed) {
            printReceipt(saleRecord);
        }

    } catch (error) {
        console.error("Error al finalizar la venta:", error);
        showAlert('Error', 'No se pudo completar la transacción de venta.', 'error');
    } finally {
        finalizeSaleBtn.disabled = false;
    }
};

/**
 * Simula la impresión de un recibo.
 * (ACTUALIZADO para incluir datos de la tienda)
 */
const printReceipt = (saleRecord) => {
    const business = state.businessInfo || { 
        businessName: 'Mi Tienda POS', 
        ownerName: 'Propietario',
        location: 'N/A',
        phone: 'N/A',
        taxId: 'N/A',
        slogan: ''
    };
    const totalItems = saleRecord.items.reduce((sum, item) => sum + item.quantity, 0);

    const receiptContent = `
        <div class="receipt">
            <h2 style="text-align: center; margin-bottom: 5px;">${business.businessName.toUpperCase()}</h2>
            <p style="text-align: center; font-size: 0.8rem; margin-top: 0;">${business.ownerName}</p>
            <p style="text-align: center; font-size: 0.8rem; margin-top: 0;">${business.location || ''}</p>
            <p style="text-align: center; font-size: 0.8rem; margin-top: 0;">
                ${business.phone ? `Tel: ${business.phone}` : ''} 
                ${business.taxId ? `| RUC: ${business.taxId}` : ''}
            </p>
            <hr style="border-style: dashed; margin: 5px 0;">

            <p><strong>Recibo No:</strong> ${saleRecord.invoiceId}</p>
            <p><strong>Fecha/Hora:</strong> ${new Date(saleRecord.date).toLocaleString('es-NI')}</p>
            <p><strong>Cajero:</strong> ${saleRecord.user}</p>
            <hr style="border-style: dashed; margin: 5px 0;">
            
            <table style="width: 100%; font-size: 0.85rem; border-collapse: collapse;">
                <thead>
                    <tr style="border-bottom: 1px solid #000;">
                        <th style="text-align: left; width: 50%;">Descripción</th>
                        <th style="text-align: center; width: 15%;">Cant</th>
                        <th style="text-align: right; width: 35%;">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${saleRecord.items.map(item => `
                        <tr>
                            <td style="text-align: left; padding: 2px 0;">${item.name}</td>
                            <td style="text-align: center;">${item.quantity}</td>
                            <td style="text-align: right;">${formatCurrency(item.subtotal)}</td>
                        </tr>
                        <tr style="font-size: 0.75rem; color: #555;">
                            <td colspan="3" style="text-align: left; padding: 0 0 5px 5px;">
                                ${formatCurrency(item.price)} x unidad
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <hr style="border-style: dashed; margin: 5px 0;">
            
            <div style="font-size: 1rem; font-weight: bold; padding: 5px 0;">
                <div style="display: flex; justify-content: space-between;">
                    <span>TOTAL (${totalItems} Productos)</span>
                    <span style="font-size: 1.2rem;">${formatCurrency(saleRecord.total)}</span>
                </div>
            </div>

            <hr style="border-style: dashed; margin: 5px 0;">
            
            <p style="font-size: 0.85rem;">Método de Pago: <strong>${saleRecord.paymentMethod}</strong></p>
            
            <div style="text-align: center; margin-top: 15px; font-size: 0.75rem;">
                <p>${business.slogan || ''}</p>
                <p>¡Gracias por su compra!</p>
                <p>Vuelva pronto.</p>
            </div>
        </div>
    `;

    const printWindow = window.open('', '', 'height=600,width=400');
    printWindow.document.write('<html><head><title>Recibo POS</title>');
    
    printWindow.document.write(`
        <style>
            @media print {
                body {
                    font-family: 'Courier New', Courier, monospace;
                    margin: 0;
                    padding: 0;
                    width: 80mm; 
                }
                .receipt {
                    width: 100%;
                    max-width: 80mm;
                    margin: 0 auto;
                    padding: 5px;
                    box-sizing: border-box;
                    color: #000;
                }
                p { margin: 3px 0; }
                @page {
                    size: auto;
                    margin: 0;
                }
            }
        </style>
    `);
    
    printWindow.document.write('</head><body>');
    printWindow.document.write(receiptContent);
    printWindow.document.write('</body></html>');
    printWindow.document.close();
    
    printWindow.onload = function() {
        printWindow.print();
    };
};

window.printReceipt = printReceipt; // Exportar para el botón de reporte


// =================================================================
// #region REPORTES Y EXPORTACIÓN
// =================================================================

/**
 * Renderiza el selector de periodos de caja en la sección de reportes.
 */
const renderReportControls = () => {
    if (!reportCashPeriodSelect) return;

    const periodsToRender = state.cashPeriods.filter(p => p.isClosed || p.id === state.cashRegister?.currentPeriodId);
    
    reportCashPeriodSelect.innerHTML = '<option value="">Todos los Periodos</option>';

    periodsToRender.sort((a, b) => new Date(b.openDate) - new Date(a.openDate));

    periodsToRender.forEach(period => {
        const option = document.createElement('option');
        const status = period.isClosed ? 'Cerrado' : 'Abierto';
        const dateText = formatDate(period.openDate) + (period.closeDate ? ' - ' + formatDate(period.closeDate) : '');
        option.value = period.id;
        option.textContent = `#${period.id} (${status}) | ${dateText} - ${period.user}`;
        reportCashPeriodSelect.appendChild(option);
    });
};

/**
 * Muestra las ventas según el filtro seleccionado.
 */
const renderReports = (periodId = null) => {
    if (!salesReportsTableBody) return;

    let filteredSales = state.salesList;
    if (periodId) {
        const id = parseInt(periodId);
        filteredSales = state.salesList.filter(sale => sale.periodId === id);
    }

    const totalSales = filteredSales.reduce((sum, s) => sum + s.total, 0);
    const totalCost = filteredSales.reduce((sum, s) => sum + s.cost, 0);
    const totalProfit = totalSales - totalCost;

    if (reportsTotalSales) reportsTotalSales.textContent = formatCurrency(totalSales);
    if (reportsTotalCost) reportsTotalCost.textContent = formatCurrency(totalCost);
    if (reportsTotalProfit) reportsTotalProfit.textContent = formatCurrency(totalProfit);


    salesReportsTableBody.innerHTML = '';
    
    if (filteredSales.length === 0) {
        salesReportsTableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No hay ventas registradas en este periodo.</td></tr>';
        return;
    }

    filteredSales.sort((a, b) => new Date(b.date) - new Date(a.date));

    filteredSales.forEach(sale => {
        const row = document.createElement('tr');
        const profitClass = sale.profit > 0 ? 'text-success' : (sale.profit < 0 ? 'text-danger' : '');
        
        // CUIDADO: El JSON.stringify debe ser seguro para onclick en HTML
        const saleJson = JSON.stringify(sale).replace(/"/g, '&quot;');
        
        row.innerHTML = `
            <td>#${sale.invoiceId}</td>
            <td>${formatDate(sale.date, true)}</td>
            <td>${sale.user}</td>
            <td>${sale.paymentMethod}</td>
            <td>${formatCurrency(sale.total)}</td>
            <td class="${profitClass}">${formatCurrency(sale.profit)}</td>
            <td style="text-align: right;">
                <button onclick="printReceipt(${saleJson})" class="btn-primary small-btn">
                     <span class="material-icons-outlined" style="font-size: 1.1rem;">print</span>
                </button>
            </td>
        `;
        salesReportsTableBody.appendChild(row);
    });
};

const handleReportFilterSubmit = (e) => {
    e.preventDefault();
    const periodId = reportCashPeriodSelect.value;
    renderReports(periodId);
};


/**
 * Exporta el inventario a un archivo Excel (.xlsx).
 */
const exportInventoryToExcel = () => {
    if (state.inventoryList.length === 0) {
        showAlert('Error', 'No hay datos en el inventario para exportar.', 'warning');
        return;
    }
    
    const dataForExport = state.inventoryList.map(p => ({
        ID: p.id,
        Nombre: p.name,
        'Cód. Barras': p.barcode || 'N/A',
        Categoría: p.category,
        'Stock Actual': p.quantity,
        'Stock Mínimo': p.minStock,
        'Precio Costo': p.cost,
        'Precio Venta': p.salePrice,
        'Veces Vendido': p.timesSold
    }));

    if (typeof XLSX === 'undefined') {
         showAlert('Error', 'La librería de exportación (xlsx.full.min.js) no está cargada.', 'error');
         return;
    }
    
    const worksheet = XLSX.utils.json_to_sheet(dataForExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Inventario");

    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `Inventario_POS_Export_${date}.xlsx`);
    
    showAlert('Exportación Exitosa', 'El inventario ha sido exportado a Excel.', 'success');
};


// =================================================================
// #region ADMIN Y MANTENIMIENTO
// =================================================================

/**
 * Muestra la confirmación para eliminar la base de datos.
 */
const handleDeleteDBConfirmation = () => {
     Swal.fire({
        title: '⚠️ Eliminar Base de Datos',
        text: '¡Esta acción es irreversible y eliminará TODOS los datos de inventario, ventas y usuarios! ¿Desea continuar?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#dc3545',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, Eliminar Todo',
        cancelButtonText: 'Cancelar'
    }).then((result) => {
        if (result.isConfirmed) {
            deleteBusinessDB().then(() => {
                showAlert('Base de Datos Eliminada', 'Se requiere una recarga para iniciar la aplicación desde cero.', 'success');
                setTimeout(() => window.location.reload(), 1500);
            }).catch(e => {
                showAlert('Error', e.message, 'error');
            });
        }
    });
};


// =================================================================
// #region INICIALIZACIÓN Y EVENTOS
// =================================================================

/**
 * Configura la UI después de un login exitoso.
 */
const initializeAppUI = () => {
    const sidebarBusinessName = document.getElementById('sidebar-business-name');
    const welcomeMessage = document.getElementById('welcome-message');
    const userRoleDisplay = document.getElementById('user-role-display');
    
    if (sidebarBusinessName) sidebarBusinessName.textContent = state.businessInfo?.businessName || 'POS App';
    if (welcomeMessage) welcomeMessage.textContent = `Bienvenido, ${state.currentUser.username}`;
    if (userRoleDisplay) userRoleDisplay.textContent = `(${state.currentUser.role.toUpperCase()})`;
    
    applyPermissions();
    
    // Renderizado inicial de componentes
    renderCategorySelects(state.categoriesList);
    renderInventory();
    renderPOSProductList();
    updateCartUI();
    renderCashStatus();
};

/**
 * Asigna todos los event listeners.
 */
const initEventListeners = () => {
    // Autenticación
    if (loginForm) loginForm.addEventListener('submit', handleLogin);
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

    // Navegación
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            showSection(e.currentTarget.dataset.section);
        });
    });

    // Inventario y Productos
    if (productForm) productForm.addEventListener('submit', handleProductSubmit);
    if (inventorySearchInput) inventorySearchInput.addEventListener('input', filterInventory);
    if (inventoryFilterCategory) inventoryFilterCategory.addEventListener('change', filterInventory);
    if (inventoryFilterLowStock) inventoryFilterLowStock.addEventListener('click', handleToggleLowStockFilter);
    if (exportInventoryBtn) exportInventoryBtn.addEventListener('click', exportInventoryToExcel);
    if (addCategoryBtn) addCategoryBtn.addEventListener('click', handleShowCategoryModal);
    
    // Categorías (Modal)
    if (categoryForm) categoryForm.addEventListener('submit', handleCategorySubmit); 
    if (closeCategoryModalBtn) closeCategoryModalBtn.addEventListener('click', handleCloseCategoryModal);
    
    // POS
    if (salesSearchInput) salesSearchInput.addEventListener('input', (e) => renderPOSProductList(e.target.value));
    if (finalizeSaleBtn) finalizeSaleBtn.addEventListener('click', handleFinalizeSale);
    if (paymentMethodSelect) paymentMethodSelect.addEventListener('change', (e) => state.currentPaymentMethod = e.target.value);

    // Reportes
    const reportFilterForm = document.getElementById('report-filter-form');
    if(reportFilterForm) reportFilterForm.addEventListener('submit', handleReportFilterSubmit);
    
    // Admin (Usuarios) 
    if(userForm) userForm.addEventListener('submit', handleUserSubmit);
    if(userRoleSelect) userRoleSelect.addEventListener('change', togglePermissionsFieldset); // NUEVO
    
    // Admin (Datos Tienda) - NUEVO
    if(businessInfoForm) businessInfoForm.addEventListener('submit', handleBusinessInfoSubmit);

    // Admin (Mantenimiento)
    if(resetDbBtn) resetDbBtn.addEventListener('click', handleDeleteDBConfirmation);

    // Iniciar el reloj
    setInterval(updateDateTimeDisplay, 1000);
    updateDateTimeDisplay(); 
};


// FUNCIÓN DE ARRANQUE FINAL
const initApp = async () => {
    try {
        await openBusinessDB();
        // Carga inicial (la primera vez que se loguea) se maneja en handleLogin
        // Si ya está logueado (ej. recarga de página), necesitaríamos lógica de sesión
        // Por ahora, la app siempre empieza en el login.
        
        // await loadInitialData(); // Se mueve a handleLogin
        initEventListeners();
        // initializeAppUI(); // Se mueve a handleLogin
    } catch (error) {
        console.error("Fallo crítico al iniciar la aplicación:", error);
        showAlert('Error Crítico de DB', 'La aplicación no pudo inicializarse. **Siga los pasos de limpieza de DB o recargue.**', 'error');
        if (appContainer) appContainer.classList.add('hidden');
        if (loginSection) loginSection.classList.remove('hidden');
    }
};

// Se cambió de 'load' a 'DOMContentLoaded' para scripts no diferidos,
// aunque 'load' funciona bien ya que app.js está al final del body.
// Dejaré 'load' como estaba en el original.
window.addEventListener('load', initApp);