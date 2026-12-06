import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app-check.js";
import { getFirestore, doc, setDoc, deleteDoc, collection, query, onSnapshot, serverTimestamp, writeBatch } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import Sortable from "https://cdn.jsdelivr.net/npm/sortablejs@1.15.0/modular/sortable.esm.js";

// CONFIGURACIÓN DE FIREBASE
const firebaseConfig = {
    apiKey: "AIzaSyBy6uxdWTglJ23HtVZpyvVDHxiDtp9-2ZQ",
    authDomain: "eng-nuance-478616-m1.firebaseapp.com",
    projectId: "eng-nuance-478616-m1",
    storageBucket: "eng-nuance-478616-m1.firebasestorage.app",
    messagingSenderId: "1085974792540",
    appId: "1:1085974792540:web:6a197669d0bbd073621999",
    measurementId: "G-E179L7D140"
};

let db = null;
let auth = null;
// Propietario: UID de su cuenta de Google y UID donde ya estaban guardados sus videos.
// No son secretos: quien protege los datos son las reglas de Firestore (firestore.rules), no este fichero.
const OWNER_GOOGLE_UID = '4E3w2fVHvQRkwitks4kb93BBn7O2';
const OWNER_DATA_UID = '6JQnlvXyGDcpJvnGg1eo32vpP7w1';

// App Check: clave de sitio de reCAPTCHA Enterprise (publica). Con App Check en modo "aplicar",
// Firestore y Auth solo aceptan peticiones que vienen de esta pagina, no de scripts sueltos.
const APP_CHECK_SITE_KEY = '6LcLBUEuAAAAAHQRZd39eXI3dASeJz7z4XQ0_6vl';
let dataUserId = null;          // Lista de Firestore que se muestra; null en modo demo (visitantes)
let isOwnerSession = false;     // true solo con la cuenta de Google del propietario
let unsubscribeFavorites = null; // Para dejar de escuchar la lista anterior al cambiar de sesion
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// Lista de ejemplo del modo demostracion (visitantes); no se guarda en Firestore
const DEFAULT_VIDEOS = [
    { videoId: 'rOQTEQkM96A', videoUrl: 'https://www.youtube.com/watch?v=rOQTEQkM96A', description: 'Tutorial: CSS Flexbox en 10 minutos', tag: 'Frontend', order: 0 },
    { videoId: 'Kp4Mvapo5kc', videoUrl: 'https://www.youtube.com/watch?v=Kp4Mvapo5kc', description: 'Curso COMPLETO de PYTHON desde CERO', tag: 'Backend', order: 1 },
    { videoId: 'sGfxAL-tWfE', videoUrl: 'https://www.youtube.com/watch?v=sGfxAL-tWfE', description: 'Conferencia: ¿Qué es la Inteligencia Artificial?', tag: 'Conferencia', order: 2 },
    { videoId: 'aircAruvnKk', videoUrl: 'https://www.youtube.com/watch?v=aircAruvnKk', description: 'But what is a neural network? - 3Blue1Brown', tag: 'IA', order: 3 },
    { videoId: 'wjZofJX0v4M', videoUrl: 'https://www.youtube.com/watch?v=wjZofJX0v4M', description: 'Transformers, the tech behind LLMs - 3Blue1Brown', tag: 'IA', order: 4 },
    { videoId: 'zjkBMFhNj_g', videoUrl: 'https://www.youtube.com/watch?v=zjkBMFhNj_g', description: 'Intro to Large Language Models - Andrej Karpathy', tag: 'IA', order: 5 },
    { videoId: '_jKylhJtPmI', videoUrl: 'https://www.youtube.com/watch?v=_jKylhJtPmI', description: 'Hacking Websites with SQL Injection - Computerphile', tag: 'Ciberseguridad', order: 6 },
    { videoId: 'b4b8ktEV4Bg', videoUrl: 'https://www.youtube.com/watch?v=b4b8ktEV4Bg', description: 'Hashing Algorithms and Security - Computerphile', tag: 'Ciberseguridad', order: 7 },
    { videoId: 'GSIDS_lvRv4', videoUrl: 'https://www.youtube.com/watch?v=GSIDS_lvRv4', description: 'Public Key Cryptography - Computerphile', tag: 'Ciberseguridad', order: 8 },
    { videoId: 'x7X9w_GIm1s', videoUrl: 'https://www.youtube.com/watch?v=x7X9w_GIm1s', description: 'Python in 100 Seconds - Fireship', tag: 'Programación', order: 9 },
    { videoId: 'DHjqpvDnNGE', videoUrl: 'https://www.youtube.com/watch?v=DHjqpvDnNGE', description: 'JavaScript in 100 Seconds - Fireship', tag: 'Programación', order: 10 },
    { videoId: 'Gjnup-PuquQ', videoUrl: 'https://www.youtube.com/watch?v=Gjnup-PuquQ', description: 'Docker in 100 Seconds - Fireship', tag: 'DevOps', order: 11 }
];

// Variables DOM
let messageBox, favoritesGrid, videoModal, addVideoBtn, addVideoBtnBottom, 
    saveEditModal, deleteConfirmModal, saveUpdateBtn, urlHint;

// VARIABLES DOM PARA FILTRADO
let searchInput, tagFilterSelect;

// Variables Reproductor
let player = null; 
let videoList = []; // Lista global con TODOS los videos de Firestore
let currentVideoIndex = -1; // Índice del video actual DENTRO de la lista FILTRADA
let isPlayerReady = false; 

// Variables Estado
let isLooping = false;
let isShuffling = false;
let viewedVideos = new Set(); // Índices de videos vistos DENTRO de la lista FILTRADA

// Variables Focus Watchdog
let focusInterval = null;
let iframeFocusTime = 0;

// --- Utilidades ---
window.handleImageError = function(imgElement, videoId) {
    imgElement.onerror = null; 
    imgElement.src = `https://img.youtube.com/vi/${videoId}/0.jpg`;
};

function extractVideoId(url) {
    const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
    const match = url.match(regex);
    return match ? match[1] : (url.length === 11 ? url : null);
}

function getThumbnailUrl(videoId) {
    return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

function showMessage(text, isError = false) {
    if (!messageBox) return;
    messageBox.textContent = text;
    messageBox.className = `mt-4 p-3 rounded-lg ${isError ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`;
    messageBox.style.display = 'block';
    setTimeout(() => { messageBox.style.display = 'none'; }, 4000);
}

// --- Lógica YouTube ---
window.onYouTubeIframeAPIReady = function() {
    try {
        player = new YT.Player('player', {
            height: '100%',
            width: '100%',
            videoId: '',
            playerVars: {
                'autoplay': 1,
                'controls': 1,
                'rel': 0,
                'modestbranding': 1,
                'origin': window.location.origin 
            },
            events: {
                'onReady': onPlayerReady,
                'onStateChange': onPlayerStateChange
            }
        });
    } catch (e) {
        console.error("Error Player:", e);
    }
}

function loadYouTubeAPI() {
    if (document.getElementById('youtube-api-script')) return; 
    const tag = document.createElement('script');
    tag.id = 'youtube-api-script';
    tag.src = "https://www.youtube.com/iframe_api";
    const firstScriptTag = document.getElementsByTagName('script')[0];
    firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
}

// Lógica inicialización SortableJS
function initializeSortable() {
    if (!favoritesGrid) return;
    
    // Si ya existe una instancia previa, la destruimos para evitar duplicados
    if (favoritesGrid.sortableInstance) {
        favoritesGrid.sortableInstance.destroy();
        favoritesGrid.sortableInstance = null;
    }
    // Reordenar guarda en Firestore: solo para el propietario
    if (!isOwnerSession) return;

    favoritesGrid.sortableInstance = new Sortable(favoritesGrid, {
        animation: 150,
        handle: '.relative', // Se puede arrastrar sosteniendo la tarjeta
        draggable: '[data-id]',
        ghostClass: 'bg-purple-100',
        onEnd: function () {
            updateOrderInFirebase();
        }
    });
}

function onPlayerReady(event) {
    isPlayerReady = true;
}

function onPlayerStateChange(event) {
    if (event.data === 0) { 
        if (isLooping) {
            player.seekTo(0);
            player.playVideo();
        } else {
            navigateVideo(1); 
        }
    }
    if (event.data === 1) {
        window.focus();
    }
}

// --- Lógica Firebase ---
async function initializeFirebase() {
    try {
        const app = initializeApp(firebaseConfig);
        if (APP_CHECK_SITE_KEY) {
            // En localhost reCAPTCHA no vale: Firebase imprime en la consola un token de depuracion
            // que hay que registrar en la consola de App Check (Administrar tokens de depuracion)
            if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
                self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
            }
            initializeAppCheck(app, {
                provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
                isTokenAutoRefreshEnabled: true
            });
        }
        db = getFirestore(app);
        auth = getAuth(app);
        
        onAuthStateChanged(auth, (user) => {
            updateLoginButton(user);
            isOwnerSession = Boolean(user && !user.isAnonymous && user.uid === OWNER_GOOGLE_UID);
            setEditingEnabled(isOwnerSession);
            if (!isOwnerSession) {
                // Visitantes y otras cuentas: lista de ejemplo en memoria, sin leer ni escribir en Firestore
                // (las reglas solo permiten al propietario, asi nadie puede generar gasto con escrituras)
                showDemoList();
                if (user && !user.isAnonymous) {
                    showMessage('Esta cuenta no es la del propietario: la página sigue en modo demostración.');
                }
                return;
            }
            dataUserId = OWNER_DATA_UID;
            showMessage('Sesion iniciada: tu lista.');
            loadFavorites(dataUserId);
        });
    } catch (error) {
        console.error("Error Firebase:", error);
        showMessage(`ERROR: ${error.message}`, true);
    }
}

function showDemoList() {
    // Muestra la lista de ejemplo sin tocar Firestore (modo demostracion). Sin parametros.
    if (unsubscribeFavorites) { unsubscribeFavorites(); unsubscribeFavorites = null; }
    dataUserId = null;
    videoList = DEFAULT_VIDEOS.map(v => ({ ...v }));
    updateTagSuggestions(videoList);
    updateTagFilterSelect(videoList);
    renderVideos();
}

function setEditingEnabled(enabled) {
    // Muestra u oculta lo que solo puede usar el propietario. enabled: true si la sesion es del propietario
    for (const id of ['add-video-btn', 'add-video-btn-bottom', 'import-btn']) {
        const b = document.getElementById(id);
        if (!b) continue;
        b.style.display = enabled ? '' : 'none';
        b.disabled = !enabled;
    }
    const banner = document.getElementById('demo-banner');
    if (banner) banner.style.display = enabled ? 'none' : '';
}

function updateLoginButton(user) {
    // Cambia el boton entre "Entrar con Google" y "Salir" segun el tipo de sesion. user: usuario de Firebase Auth
    const btn = document.getElementById('login-btn');
    const text = document.getElementById('login-text');
    if (!btn || !text) return;
    const loggedIn = user && !user.isAnonymous;
    // Con sesion: boton sencillo "Cerrar sesion" sin el logo (clase gsi-btn--out)
    text.textContent = loggedIn ? 'Cerrar sesión' : 'Iniciar sesión con Google';
    btn.classList.toggle('gsi-btn--out', Boolean(loggedIn));
}

function parseImportFile(text) {
    // Saca los videos de un fichero de importacion. text: contenido del fichero.
    // Acepta JSON [{videoId, title}] o cualquier texto con enlaces de YouTube (uno o varios por linea).
    // Devuelve [{videoId, description}] sin IDs repetidos.
    let items = [];
    try {
        const data = JSON.parse(text);
        if (Array.isArray(data)) {
            items = data.map(v => ({ videoId: String(v.videoId || ''), description: String(v.title || v.description || v.videoId || '') }));
        }
    } catch {
        const re = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/g;
        for (const m of text.matchAll(re)) items.push({ videoId: m[1], description: m[1] });
    }
    // Mismas restricciones que firestore.rules, para que ninguna escritura del lote sea rechazada
    const seen = new Set();
    return items
        .filter(v => /^[A-Za-z0-9_-]{11}$/.test(v.videoId) && !seen.has(v.videoId) && seen.add(v.videoId))
        .map(v => ({ videoId: v.videoId, description: v.description.trim().slice(0, 300) || v.videoId }));
}

async function importVideos(file) {
    // Anade a la lista actual los videos del fichero que aun no esten. file: File elegido por el usuario
    if (!isOwnerSession || !dataUserId) {
        return showMessage('Solo el propietario puede importar vídeos', true);
    }
    const items = parseImportFile(await file.text());
    if (items.length === 0) return showMessage('El fichero no tiene enlaces de YouTube válidos', true);

    const existing = new Set(videoList.map(v => v.videoId));
    const missing = items.filter(v => !existing.has(v.videoId));
    if (missing.length === 0) return showMessage(`Los ${items.length} vídeos ya estaban en tu lista`);

    const tag = (prompt(`${missing.length} vídeos nuevos (${items.length - missing.length} ya estaban). Etiqueta:`, 'Música') || '').trim();
    if (!tag) return showMessage('Importación cancelada');
    if (tag.length > 50) return showMessage('La etiqueta no puede pasar de 50 caracteres', true);

    let order = videoList.reduce((max, v) => (v.order > max ? v.order : max), -1) + 1;
    const path = `artifacts/${appId}/users/${dataUserId}/favorites`;
    try {
        // Lotes de 400 escrituras (Firestore admite hasta 500 por lote); cada lote es todo o nada
        for (let i = 0; i < missing.length; i += 400) {
            const batch = writeBatch(db);
            for (const v of missing.slice(i, i + 400)) {
                batch.set(doc(db, path, v.videoId), {
                    videoId: v.videoId,
                    videoUrl: `https://www.youtube.com/watch?v=${v.videoId}`,
                    tag,
                    description: v.description,
                    savedAt: serverTimestamp(),
                    order: order++
                });
            }
            await batch.commit();
        }
        showMessage(`Importados ${missing.length} vídeos con la etiqueta "${tag}"`);
    } catch (e) {
        console.error(e);
        showMessage(`Error al importar: ${e.message}`, true);
    }
}

async function toggleLogin() {
    // Inicia sesion con Google o la cierra (al cerrarla se vuelve a una sesion anonima). Sin parametros.
    try {
        if (auth.currentUser && !auth.currentUser.isAnonymous) {
            await signOut(auth);
        } else {
            await signInWithPopup(auth, new GoogleAuthProvider());
        }
    } catch (e) {
        showMessage(`Error al iniciar sesion: ${e.message}`, true);
    }
}

function loadFavorites(currentUserId) {
    // Escucha en tiempo real la lista de favoritos de un usuario. currentUserId: UID cuya lista se muestra
    const favoritesCollectionPath = `artifacts/${appId}/users/${currentUserId}/favorites`;
    const q = query(collection(db, favoritesCollectionPath));
    if (unsubscribeFavorites) unsubscribeFavorites();

    unsubscribeFavorites = onSnapshot(q, (snapshot) => {
        videoList = []; 
        
        if (snapshot.empty) {
            favoritesGrid.innerHTML = '<p class="text-gray-400 col-span-full">Todavía no hay vídeos. Añade el primero.</p>';

            updateTagSuggestions(videoList);
            updateTagFilterSelect(videoList); 
            return;
        }

        const docs = [];
        snapshot.forEach((doc) => docs.push(doc.data()));
        videoList = docs; 
        
        // ORDENAR: Ordenar la lista global por el campo 'order'
        videoList.sort((a, b) => (a.order || 0) - (b.order || 0));
        
        updateTagSuggestions(videoList);
        updateTagFilterSelect(videoList);
        renderVideos();
    }, (e) => {
        console.error(e);
        showMessage('No tienes permiso para ver esta lista.', true);
    });
}

// Obtiene la lista de videos que cumplen con los filtros actuales
function getFilteredVideoList() {
    const searchTerm = searchInput ? searchInput.value.toLowerCase().trim() : '';
    const selectedTag = tagFilterSelect ? tagFilterSelect.value.trim() : '';
    
    return videoList.filter(video => {
        const matchesSearch = !searchTerm || 
                              video.description.toLowerCase().includes(searchTerm) ||
                              video.tag.toLowerCase().includes(searchTerm);
        
        const matchesTag = !selectedTag || video.tag === selectedTag;

        return matchesSearch && matchesTag;
    });
}

// Función principal de renderizado y filtrado
function renderVideos() {
    const filteredList = getFilteredVideoList();

    favoritesGrid.innerHTML = ''; 

    currentVideoIndex = -1;
    viewedVideos.clear();

    if (filteredList.length === 0) {
        favoritesGrid.innerHTML = `<p class="text-gray-400 col-span-full">No se encontraron videos que coincidan.</p>`;
        if (favoritesGrid.sortableInstance) {
             favoritesGrid.sortableInstance.destroy();
             favoritesGrid.sortableInstance = null;
        }
        return;
    }

    filteredList.forEach((data) => {
        favoritesGrid.appendChild(createVideoCard(data));
    });
    
    initializeSortable();
}

function el(tag, className, text) {
    // Crea un elemento con clases y texto plano. tag: etiqueta HTML; className: clases; text: texto opcional
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function createVideoCard(data) {
    // Construye la tarjeta de un video sin innerHTML. data: documento del video (videoId, description, tag, order)
    const card = el('div', 'relative bg-gray-50 rounded-lg shadow-md overflow-hidden transform transition duration-200 ease-in-out group' + (isOwnerSession ? ' cursor-grab' : ''));
    card.dataset.id = data.videoId;
    card.dataset.order = data.order !== undefined ? data.order : 999;

    const thumb = el('div', 'video-container cursor-pointer');
    const img = el('img', 'w-full h-full object-cover');
    img.src = getThumbnailUrl(data.videoId);
    img.alt = 'Miniatura';
    img.addEventListener('error', () => handleImageError(img, data.videoId));
    thumb.appendChild(img);
    thumb.addEventListener('click', () => openModal(data.videoId));

    const body = el('div', 'p-4');
    const title = el('div', 'font-bold text-gray-100 line-clamp-2 cursor-pointer', data.description);
    title.title = data.description;
    title.addEventListener('click', () => openModal(data.videoId));
    body.append(title, el('span', 'inline-block mt-2 px-2 py-0.5 text-xs font-medium text-purple-800 bg-purple-100 rounded-full', data.tag));

    const actions = el('div', 'absolute top-2 right-2 flex gap-1 transition-opacity duration-300 sm:opacity-0 sm:group-hover:opacity-100');
    const editBtn = el('button', 'bg-blue-500 text-white p-1 rounded-full w-8 h-8 flex items-center justify-center shadow-lg hover:bg-blue-600 transition');
    editBtn.appendChild(el('i', 'fas fa-pen'));
    editBtn.addEventListener('click', (e) => { e.stopPropagation(); openSaveEditModal(data); });
    const delBtn = el('button', 'bg-red-600 text-white p-1 rounded-full w-8 h-8 flex items-center justify-center shadow-lg hover:bg-red-700 transition');
    delBtn.appendChild(el('i', 'fas fa-trash-alt'));
    delBtn.addEventListener('click', (e) => { e.stopPropagation(); openDeleteConfirmModal(data.videoId, data.description); });
    actions.append(editBtn, delBtn);

    card.append(thumb, body);
    if (isOwnerSession) card.appendChild(actions);
    return card;
}

// Lógica de Guardado de Orden en Firebase
async function updateOrderInFirebase() {
    const currentUserId = dataUserId;
    if (!currentUserId) return;
    
    const cards = Array.from(favoritesGrid.children).filter(el => el.getAttribute('data-id'));
    
    for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const videoId = card.getAttribute('data-id');
        
        if (parseInt(card.getAttribute('data-order')) !== i) {
            card.setAttribute('data-order', i);
            
            try {
                await setDoc(doc(db, `artifacts/${appId}/users/${currentUserId}/favorites/${videoId}`), {
                    order: i,
                }, { merge: true });
                
            } catch (e) {
                console.error("Error al actualizar orden:", e);
                showMessage("Error al guardar el nuevo orden.", true);
            }
        }
    }
}

// Función para popular el SELECT del filtro
function updateTagFilterSelect(list) {
    const uniqueTags = new Set();
    list.forEach(video => {
        if (video.tag && video.tag.trim() !== '') {
            uniqueTags.add(video.tag.trim());
        }
    });

    if (tagFilterSelect) {
        const currentSelection = tagFilterSelect.value;
        tagFilterSelect.innerHTML = '<option value="">Todas las Etiquetas</option>'; 
        
        Array.from(uniqueTags).sort().forEach(tag => {
            const option = document.createElement('option');
            option.value = tag;
            option.textContent = tag;
            
            if (currentSelection === tag) {
                option.selected = true;
            }
            tagFilterSelect.appendChild(option);
        });
    }
}

function updateTagSuggestions(list) {
    const uniqueTags = new Set();
    list.forEach(video => {
        if (video.tag && video.tag.trim() !== '') {
            uniqueTags.add(video.tag.trim());
        }
    });

    const datalist = document.getElementById('tag-suggestions');
    if (datalist) {
        datalist.innerHTML = ''; 
        Array.from(uniqueTags).sort().forEach(tag => {
            const option = document.createElement('option');
            option.value = tag;
            datalist.appendChild(option);
        });
    }
}

// --- Control UI ---
window.openModal = function(videoId) {
    const filteredList = getFilteredVideoList(); 
    const index = filteredList.findIndex(v => v.videoId === videoId);
    
    if (index !== -1) {
        currentVideoIndex = index;
    }

    if (isShuffling) {
        viewedVideos.clear();
        viewedVideos.add(currentVideoIndex); 
    }

    videoModal.style.display = 'block';
    document.body.style.overflow = 'hidden'; 
    updateBadgeUI();
    startFocusWatchdog(); 

    if (isPlayerReady && player && typeof player.loadVideoById === 'function') {
        player.loadVideoById(videoId, 0, 'large');
    } else {
        showMessage("Cargando reproductor...", false);
    }
}

window.closeModal = function() {
    if (isPlayerReady && player && typeof player.stopVideo === 'function') {
        player.stopVideo();
    }
    videoModal.style.display = 'none';
    document.body.style.overflow = 'auto';
    stopFocusWatchdog(); 
    window.focus(); 
}

function startFocusWatchdog() {
    stopFocusWatchdog(); 
    iframeFocusTime = 0;
    focusInterval = setInterval(() => {
        if (document.activeElement && document.activeElement.tagName === 'IFRAME') {
            iframeFocusTime++;
            if (iframeFocusTime >= 3) {
                window.focus(); 
                if (document.activeElement) document.activeElement.blur(); 
                iframeFocusTime = 0; 
            }
        } else {
            iframeFocusTime = 0;
        }
    }, 1000);
}

function stopFocusWatchdog() {
    if (focusInterval) {
        clearInterval(focusInterval);
        focusInterval = null;
    }
}

window.navigateVideo = function(direction) {
    const activeList = getFilteredVideoList();
    if (activeList.length === 0) return;
    
    if (activeList.length === 1) {
        if (isLooping) {
            restartVideo(); 
            return;
        } else {
            if (player) player.stopVideo(); 
            showMessage("Fin de la lista filtrada.", false);
            return;
        }
    }

    let newIndex = currentVideoIndex;

    if (isShuffling && direction === 1) {
        let availableIndices = [];
        for (let i = 0; i < activeList.length; i++) {
            if (!viewedVideos.has(i) && i !== currentVideoIndex) {
                availableIndices.push(i);
            }
        }
        if (availableIndices.length === 0) {
            viewedVideos.clear();
            for (let i = 0; i < activeList.length; i++) {
                if (i !== currentVideoIndex) availableIndices.push(i);
            }
        }
        if (availableIndices.length > 0) {
            const randomIndex = Math.floor(Math.random() * availableIndices.length);
            newIndex = availableIndices[randomIndex];
            viewedVideos.add(newIndex);
        } else {
            newIndex = 0;
        }
    } else {
        newIndex = currentVideoIndex + direction;
        if (newIndex >= activeList.length) newIndex = 0;
        if (newIndex < 0) newIndex = activeList.length - 1;
    }
    
    currentVideoIndex = newIndex;
    
    if (isPlayerReady && player) {
        player.loadVideoById(activeList[currentVideoIndex].videoId, 0, 'large');
    }
}

// --- Control Modos ---
window.toggleLoop = function() {
    isLooping = !isLooping;
    updateBadgeUI();
}

window.toggleShuffle = function() {
    isShuffling = !isShuffling;
    if (isShuffling) {
        viewedVideos.clear();
        if(currentVideoIndex !== -1) {
            viewedVideos.add(currentVideoIndex);
        }
    }
    updateBadgeUI();
}

function updateBadgeUI() {
    const loopBadge = document.getElementById('badge-loop');
    const shuffleBadge = document.getElementById('badge-shuffle');
    if (loopBadge) {
        if (isLooping) loopBadge.classList.add('active');
        else loopBadge.classList.remove('active');
    }
    if (shuffleBadge) {
        if (isShuffling) shuffleBadge.classList.add('active');
        else shuffleBadge.classList.remove('active');
    }
}

function changeVolume(delta) {
    if (!isPlayerReady || !player || typeof player.getVolume !== 'function') return;
    let newVolume = Math.max(0, Math.min(100, player.getVolume() + delta));
    player.setVolume(newVolume);
    showMessage(`Volumen: ${newVolume}%`);
}

function seekVideo(delta) {
    if (!isPlayerReady || !player || typeof player.getCurrentTime !== 'function') return;
    let newTime = Math.max(0, Math.min(player.getDuration(), player.getCurrentTime() + delta));
    player.seekTo(newTime, true);
    showMessage(`Tiempo: ${formatTime(newTime)}`);
}

function restartVideo() {
    if (!isPlayerReady || !player) return;
    player.seekTo(0, true);
    showMessage("Reiniciado");
}

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);
    return `${minutes}:${remainingSeconds < 10 ? '0' : ''}${remainingSeconds}`;
}

// --- Modales Edit/Delete ---
window.openSaveEditModal = function(data = null) {
    const title = document.getElementById('save-edit-title');
    const urlInput = document.getElementById('modal-video-url');
    const tagInput = document.getElementById('modal-video-tag');
    const descriptionInput = document.getElementById('modal-video-description');
    const editingIdInput = document.getElementById('editing-video-id');
    
    urlInput.value = ''; tagInput.value = ''; descriptionInput.value = ''; editingIdInput.value = '';
    saveUpdateBtn.replaceWith(saveUpdateBtn.cloneNode(true)); 
    saveUpdateBtn = document.getElementById('save-update-btn');

    if (data) {
        title.textContent = "Modificar Video";
        urlInput.value = `https://www.youtube.com/watch?v=${data.videoId}`;
        tagInput.value = data.tag;
        descriptionInput.value = data.description;
        editingIdInput.value = data.videoId;
        urlInput.disabled = true;
        if(urlHint) urlHint.style.display = 'block';
        saveUpdateBtn.textContent = "Actualizar Video";
        saveUpdateBtn.addEventListener('click', () => handleSaveUpdate(true));
    } else {
        title.textContent = "Guardar Nuevo Video";
        urlInput.disabled = false;
        if(urlHint) urlHint.style.display = 'none';
        saveUpdateBtn.textContent = "Guardar Video";
        saveUpdateBtn.addEventListener('click', () => handleSaveUpdate(false));
    }
    saveEditModal.style.display = 'block';
}

window.closeSaveEditModal = () => saveEditModal.style.display = 'none';

window.openDeleteConfirmModal = (id, desc) => {
    document.getElementById('video-to-delete-title').textContent = desc;
    document.getElementById('deleting-video-id').value = id;
    deleteConfirmModal.style.display = 'block';
}

window.closeDeleteConfirmModal = () => deleteConfirmModal.style.display = 'none';

async function saveFavoriteVideo(videoId, videoUrl, videoTag, videoName) {
    const currentUserId = dataUserId;
    if(!currentUserId) return showMessage("Error: Sin usuario activo", true);
    
    const newOrder = videoList.length > 0 ? (videoList.reduce((max, v) => v.order > max ? v.order : max, 0) || 0) + 1 : 0;
    
    try {
        await setDoc(doc(db, `artifacts/${appId}/users/${currentUserId}/favorites/${videoId}`), {
            videoId, 
            videoUrl, 
            tag: videoTag, 
            description: videoName, 
            savedAt: serverTimestamp(),
            order: newOrder
        }, { merge: true });
        closeSaveEditModal();
        showMessage("Video guardado correctamente");
    } catch(e) { console.error(e); showMessage("Error al guardar", true); }
}

function handleSaveUpdate(isUpdate) {
    const url = document.getElementById('modal-video-url').value;
    const tag = document.getElementById('modal-video-tag').value || 'Sin Tag';
    const name = document.getElementById('modal-video-description').value;
    const editId = document.getElementById('editing-video-id').value;
    
    if(!name) return showMessage("Nombre obligatorio", true);
    
    let vidId = isUpdate ? editId : extractVideoId(url);
    if(!vidId) return showMessage("URL inválida", true);
    
    saveFavoriteVideo(vidId, url, tag, name);
}

async function deleteVideo() {
    const vidId = document.getElementById('deleting-video-id').value;
    const currentUserId = dataUserId;
    if(!vidId || !currentUserId) return;
    try {
        await deleteDoc(doc(db, `artifacts/${appId}/users/${currentUserId}/favorites/${vidId}`));
        closeDeleteConfirmModal();
        showMessage("Video eliminado");
    } catch(e) { console.error(e); }
}

// --- Inicio ---
document.addEventListener('DOMContentLoaded', () => {
    messageBox = document.getElementById('message-box');
    favoritesGrid = document.getElementById('favorites-grid');
    videoModal = document.getElementById('video-modal');
    addVideoBtn = document.getElementById('add-video-btn');
    addVideoBtnBottom = document.getElementById('add-video-btn-bottom');
    saveEditModal = document.getElementById('save-edit-modal');
    deleteConfirmModal = document.getElementById('delete-confirm-modal');
    saveUpdateBtn = document.getElementById('save-update-btn');
    urlHint = document.getElementById('url-hint');
    
    searchInput = document.getElementById('search-input');
    tagFilterSelect = document.getElementById('tag-filter-select');
    
    document.getElementById('confirm-delete-btn').addEventListener('click', deleteVideo);
    const loginBtn = document.getElementById('login-btn');
    if (loginBtn) loginBtn.addEventListener('click', toggleLogin);
    const importBtn = document.getElementById('import-btn');
    const importFile = document.getElementById('import-file');
    if (importBtn && importFile) {
        importBtn.addEventListener('click', () => importFile.click());
        importFile.addEventListener('change', () => {
            const file = importFile.files[0];
            importFile.value = ''; // Permite volver a elegir el mismo fichero
            if (file) importVideos(file);
        });
    }
    
    if(searchInput) {
        searchInput.addEventListener('keyup', renderVideos);
    }
    if(tagFilterSelect) {
        tagFilterSelect.addEventListener('change', renderVideos);
    }

    if (addVideoBtnBottom) {
        addVideoBtnBottom.addEventListener('click', () => {
            openSaveEditModal(null); // Abre la modal en modo "Nuevo Video"
        });
    }
    
    // Listener de Teclado
    document.addEventListener('keydown', (e) => {
        if (videoModal.style.display === 'block') {
            if (document.activeElement.tagName === 'INPUT') return;

            const key = e.key.toLowerCase();
            switch (key) {
                case 'a': navigateVideo(-1); break;
                case 'd': navigateVideo(1); break;
                case 'w': changeVolume(5); break;
                case 's': changeVolume(-5); break;
                case 'q': seekVideo(-10); break;
                case 'e': seekVideo(10); break;
                case 'r': restartVideo(); break;
                case 'z': toggleLoop(); break;
                case 'x': toggleShuffle(); break;
                case 'escape': closeModal(); break;
            }
        } else { 
            if (e.key === 'Escape') {
                if (saveEditModal.style.display === 'block') closeSaveEditModal();
                if (deleteConfirmModal.style.display === 'block') closeDeleteConfirmModal();
            }
        }
    });

    const videoContainer = document.querySelector('.video-container');
    if (videoContainer) {
        videoContainer.addEventListener('mouseleave', () => {
            window.focus();
            if (document.activeElement && document.activeElement.tagName === 'IFRAME') {
                document.activeElement.blur(); 
            }
        });
    }
    
    if (videoModal) videoModal.addEventListener('click', () => window.focus());

    initializeFirebase();
    loadYouTubeAPI();
});