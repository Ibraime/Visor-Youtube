import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, setDoc, deleteDoc, collection, query, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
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
let overrideUserId = null; // Variable de desvío para el Modo Administrador
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// LISTA DE VIDEOS POR DEFECTO ACTUALIZADA
const DEFAULT_VIDEOS = [
    { videoId: 'rOQTEQkM96A', videoUrl: 'https://www.youtube.com/watch?v=rOQTEQkM96A', description: 'Tutorial: CSS Flexbox en 10 minutos', tag: 'Frontend', order: 0 },
    { videoId: 'Kp4Mvapo5kc', videoUrl: 'https://www.youtube.com/watch?v=Kp4Mvapo5kc', description: 'Curso COMPLETO de PYTHON desde CERO', tag: 'Backend', order: 1 },
    { videoId: 'sGfxAL-tWfE', videoUrl: 'https://www.youtube.com/watch?v=sGfxAL-tWfE', description: 'Conferencia: ¿Qué es la Inteligencia Artificial?', tag: 'Conferencia', order: 2 }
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
    }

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
        db = getFirestore(app);
        auth = getAuth(app);
        
        // 🔒 MECANISMO DE CONTROL DE USUARIO ADMINISTRADOR
        const urlParams = new URLSearchParams(window.location.search);
        const secretKey = urlParams.get('admin');
        const MI_PALABRA_SECRETA = 'REMOVED'; 
        
        if (secretKey === MI_PALABRA_SECRETA) {
            console.log("¡Modo Administrador detectado!");
            overrideUserId = "6JQnlvXyGDcpJvnGg1eo32vpP7w1"; 
        }

        // Siempre iniciamos sesión de forma anónima para que Firebase Auth esté activo
        await signInAnonymously(auth);
        
        onAuthStateChanged(auth, (user) => {
            if (user) {
                // Si somos admin usa tu UID persistente, si no usa el UID anónimo del visitante
                const currentUserId = overrideUserId ? overrideUserId : user.uid;
                if (addVideoBtn) addVideoBtn.disabled = false; 
                if (addVideoBtnBottom) addVideoBtnBottom.disabled = false;
                
                if (overrideUserId) {
                    showMessage("Sesión maestra restaurada con éxito.");
                }
                
                loadFavorites(currentUserId); 
            } else {
                showMessage("Error de autenticación.", true);
            }
        });
    } catch (error) {
        console.error("Error Firebase:", error);
        showMessage(`ERROR: ${error.message}`, true);
    }
}

async function populateDefaultVideos(currentUserId) {
    const favoritesCollectionPath = `artifacts/${appId}/users/${currentUserId}/favorites`;
    
    for (const video of DEFAULT_VIDEOS) {
        try {
            await setDoc(doc(db, favoritesCollectionPath, video.videoId), {
                ...video,
                savedAt: serverTimestamp()
            });
        } catch (e) {
            console.error(`Error al guardar video por defecto ${video.videoId}:`, e);
        }
    }
}

function loadFavorites(currentUserId) {
    const favoritesCollectionPath = `artifacts/${appId}/users/${currentUserId}/favorites`;
    const q = query(collection(db, favoritesCollectionPath));
    
    onSnapshot(q, (snapshot) => {
        videoList = []; 
        
        if (snapshot.empty) {
            if (currentUserId) {
                populateDefaultVideos(currentUserId);
            }
            favoritesGrid.innerHTML = '<p class="text-gray-400 col-span-full">Cargando videos de demostración...</p>';
            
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
        const thumbnailUrl = getThumbnailUrl(data.videoId);
        const card = document.createElement('div');
        
        card.className = 'relative bg-gray-50 rounded-lg shadow-md overflow-hidden transform transition duration-200 ease-in-out group cursor-grab';
        card.setAttribute('data-id', data.videoId);
        card.setAttribute('data-order', data.order !== undefined ? data.order : 999); 
        
        card.innerHTML = `
            <div class="video-container cursor-pointer" onclick="openModal('${data.videoId}')">
                <img src="${thumbnailUrl}" alt="Miniatura" class="w-full h-full object-cover" onerror="handleImageError(this, '${data.videoId}')">
            </div>
            <div class="p-4">
                <div class="font-bold text-gray-100 line-clamp-2 cursor-pointer" onclick="openModal('${data.videoId}')" title="${data.description}">
                    ${data.description}
                </div>
                <span class="inline-block mt-2 px-2 py-0.5 text-xs font-medium text-purple-800 bg-purple-100 rounded-full">${data.tag}</span>
            </div>
            <div class="absolute top-2 right-2 flex gap-1 transition-opacity duration-300 sm:opacity-0 sm:group-hover:opacity-100">
                <button class="bg-blue-500 text-white p-1 rounded-full w-8 h-8 flex items-center justify-center shadow-lg hover:bg-blue-600 transition"
                        onclick="event.stopPropagation(); openSaveEditModal(${JSON.stringify(data).replace(/"/g, '&quot;')})"><i class="fas fa-pen"></i></button>
                <button class="bg-red-600 text-white p-1 rounded-full w-8 h-8 flex items-center justify-center shadow-lg hover:bg-red-700 transition"
                        onclick="event.stopPropagation(); openDeleteConfirmModal('${data.videoId}', '${data.description.replace(/'/g, "\\'")}')"><i class="fas fa-trash-alt"></i></button>
            </div>
        `;
        favoritesGrid.appendChild(card);
    });
    
    initializeSortable();
}

// Lógica de Guardado de Orden en Firebase
async function updateOrderInFirebase() {
    const currentUserId = overrideUserId ? overrideUserId : auth.currentUser?.uid;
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
    const currentUserId = overrideUserId ? overrideUserId : auth.currentUser?.uid;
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
    const currentUserId = overrideUserId ? overrideUserId : auth.currentUser?.uid;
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