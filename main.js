const API_BASE = 'http://localhost:8080/api'; // Point to API Gateway

// State
let notes = [];
let tags = new Set();
let currentFilter = null; // null means 'All Notes' (based on Tag)
let searchQuery = '';
let searchType = 'title';
let currentPage = 0;
let totalPages = 1;
const pageSize = 25;
let users = [];
let currentUser = null; // null means 'Guest' (no user)
let triggeredReminders = new Set(); // Track shown reminders in current session

// DOM Elements
const notesGrid = document.getElementById('notes-grid');
const tagList = document.getElementById('tag-list');
const btnNewNote = document.getElementById('btn-new-note');
const btnSwitchUser = document.getElementById('btn-switch-user');
const modal = document.getElementById('note-modal');
const form = document.getElementById('note-form');
const btnCloseModal = document.getElementById('btn-close-modal');
const btnCancel = document.getElementById('btn-cancel');
const btnEditNote = document.getElementById('btn-edit-note');
const noteView = document.getElementById('note-view');

// Search & Pagination Elements
const searchInput = document.getElementById('search-input');
const searchTypeSelect = document.getElementById('search-type');
const paginationControls = document.getElementById('pagination-controls');
const btnPrevPage = document.getElementById('btn-prev-page');
const btnNextPage = document.getElementById('btn-next-page');
const pageInfo = document.getElementById('page-info');

// User Elements
const notebookCover = document.getElementById('notebook-cover');
const mainApp = document.getElementById('app');
const userSelectionGrid = document.getElementById('user-selection-grid');
const selectUser = document.getElementById('note-user');
const btnShowNewUser = document.getElementById('btn-show-new-user');
const newUserForm = document.getElementById('new-user-form');
const newUsername = document.getElementById('new-username');
const newEmail = document.getElementById('new-email');
const viewAuthor = document.getElementById('view-author');

// Inputs
const inputTitle = document.getElementById('note-title');
const inputContent = document.getElementById('note-content');
const inputTags = document.getElementById('note-tags');
const inputFile = document.getElementById('note-file');
const fileStatus = document.getElementById('file-status');

// Read Mode View Elements
const viewTitle = document.getElementById('view-title');
const viewDate = document.getElementById('view-date');
const viewTags = document.getElementById('view-tags');
const viewReminders = document.getElementById('view-reminders');
const viewContent = document.getElementById('view-content');
const viewAttachments = document.getElementById('view-attachments');
const editFilesList = document.getElementById('edit-files-list');
const newFilesList = document.getElementById('new-files-list');
const marqueeContainer = document.getElementById('marquee-container');
const marqueeContent = document.getElementById('marquee-content');
const rightColumn = document.getElementById('right-column');
const remindersList = document.getElementById('reminders-list');

// Health Status Elements
const serverStatusDot = document.getElementById('server-status-dot');
const serverStatusText = document.getElementById('server-status-text');

// Init
let currentNote = null; // Track note being viewed/edited
let newFiles = [];
async function init() {
    startHealthCheck();
    await fetchUsers(); // Load users for cover
    // App continues after user selects profile

    // Setup Cover UI events
    btnShowNewUser.addEventListener('click', () => {
        newUserForm.classList.remove('hidden');
        btnShowNewUser.classList.add('hidden');
    });

    newUserForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const formData = new FormData();
            formData.append('username', newUsername.value);
            formData.append('email', newEmail.value);
            const res = await fetch(`${API_BASE}/users`, { method: 'POST', body: formData });
            if (res.ok) {
                await fetchUsers();
                newUserForm.reset();
                newUserForm.classList.add('hidden');
                btnShowNewUser.classList.remove('hidden');
            } else {
                const errText = await res.text();
                alert(`Ошибка создания аккаунта:\n${errText}`);
            }
        } catch (err) {
            console.error(err);
        }
    });
}

async function startApp(user = null) {
    currentUser = user;

    // Open Notebook Animation
    notebookCover.classList.add('notebook-opening');
    setTimeout(() => {
        notebookCover.style.display = 'none';
        mainApp.classList.remove('hidden');
    }, 800);

    // Initial fetch
    await fetchNotes();
    renderSidebar();

    // Poll for AI updates every 15 seconds
    setInterval(async () => {
        // Always fetch notes to keep reminders updated in background, 
        // but don't re-render the main grid if search is active
        await fetchNotes(false);
    }, 15000);

    // Check for due reminders every minute
    setInterval(checkDueReminders, 60000);
    checkDueReminders(); // Initial check
}

// Switch back to User Selection Cover
function showCover() {
    currentUser = null;
    mainApp.classList.add('hidden');

    // Reset animation
    notebookCover.style.display = 'flex';
    notebookCover.classList.remove('notebook-opening');

    // Refresh user list
    fetchUsers();
}
if (btnSwitchUser) {
    btnSwitchUser.addEventListener('click', showCover);
}

// Health Check Logic (Spring Boot Actuator)
function startHealthCheck() {
    checkHealth();
    setInterval(checkHealth, 5000); // Check every 5 seconds
}

async function checkHealth() {
    try {
        // Points to /actuator/health on the Notebook microservice via API Gateway
        const res = await fetch(`http://localhost:8080/notebook-health`);
        const data = await res.json();

        if (data.status === 'UP') {
            serverStatusDot.className = 'status-dot online';
            serverStatusText.textContent = 'Сервер работает';
            serverStatusText.style.color = '#10b981';
        } else {
            throw new Error('Status not UP');
        }
    } catch (e) {
        serverStatusDot.className = 'status-dot offline';
        serverStatusText.textContent = 'Сервер недоступен (Ожидание...)';
        serverStatusText.style.color = '#ef4444';
    }
}

// Fetch Users
async function fetchUsers(retries = 8) {
    try {
        const res = await fetch(`${API_BASE}/users`);
        if (!res.ok) {
            const errText = await res.text();
            throw new Error(`HTTP ${res.status}: ${errText.substring(0, 100)}`);
        }
        users = await res.json();
        renderUserCover();
        renderUserDropdown();
    } catch (e) {
        console.error("Failed to fetch users", e);
        if (retries > 0 && e.message.includes('Failed to fetch')) {
            userSelectionGrid.innerHTML = `<p style="color: var(--text-muted)">Ожидание запуска сервера... (осталось попыток: ${retries})</p>`;
            setTimeout(() => fetchUsers(retries - 1), 5000); // Retry after 5s
        } else {
            userSelectionGrid.innerHTML = `<p style="color: var(--danger-color)">Ошибка подключения: ${escapeHtml(e.message)}</p>
            <p style="font-size: 0.8rem; color: #94a3b8; margin-top: 10px;">Совет: проверьте консоль бэкенда. Возможно микросервис <b>notebook</b> или <b>api-gateway</b> завершился с ошибкой, или Eureka еще не обновила роутинг.</p>`;
        }
    }
}

function renderUserCover() {
    userSelectionGrid.innerHTML = '';

    // Only users from DB (No Guest login directly on cover based on requirements)
    if (users.length === 0) {
        userSelectionGrid.innerHTML = `<p style="color: var(--text-muted)">Профили не найдены. Создайте новый!</p>`;
        return;
    }

    users.forEach(user => {
        const div = document.createElement('div');
        div.className = 'user-profile-card';
        div.innerHTML = `
            <div class="user-avatar">${user.username.charAt(0).toUpperCase()}</div>
            <div class="user-info text-center">
                <div class="user-name">${escapeHtml(user.username)}</div>
            </div>
        `;
        div.onclick = () => startApp(user);

        // Add random cartoon sticker to profile
        const decorators = ['cat', 'rocket', 'robot', 'star'];
        const randomDeco = decorators[Math.floor(Math.random() * decorators.length)];
        const decoDiv = document.createElement('div');
        decoDiv.className = `cartoon-decorator decorator-${randomDeco}`;
        div.appendChild(decoDiv);

        userSelectionGrid.appendChild(div);
    });
}

function renderUserDropdown() {
    selectUser.innerHTML = '<option value="">Гость (без пользователя)</option>';
    users.forEach(u => {
        selectUser.innerHTML += `<option value="${u.id}">${escapeHtml(u.username)}</option>`;
    });
}

// Fetch Tags separately to ensure sidebar is always up to date
async function fetchTags() {
    try {
        const res = await fetch(`${API_BASE}/tags`);
        const data = await res.json();
        tags.clear();
        data.forEach(t => tags.add(t.name));
        renderSidebar();
    } catch (e) {
        console.error("Failed to fetch tags", e);
    }
}

// Fetch Notes (Enhanced with Search and Pagination)
async function fetchNotes(render = true) {
    try {
        let url = `${API_BASE}/notes/search?page=${currentPage}&size=${pageSize}`;
        if (searchQuery) url += `&query=${encodeURIComponent(searchQuery)}&type=${searchType}`;
        if (currentFilter) url += `&tag=${encodeURIComponent(currentFilter)}`;

        // Filter by current user (show only own notes + guest notes)
        if (currentUser) {
            url += `&userId=${currentUser.id}`;
        }

        const res = await fetch(url);
        const data = await res.json();

        // If we are background polling and search/filter is active, 
        // we only update our internal notes list for reminder checking, 
        // but we don't disrupt the user's current view if render is false.
        if (!render && (searchQuery || currentFilter)) {
            // Update the global notes list but don't re-render UI
            // This ensures checkDueReminders has the latest data
            notes = data.content;
            return;
        }

        notes = data.content;
        totalPages = data.totalPages;

        if (searchQuery) {
            // When searching, show only tags from the search results
            tags.clear();
            notes.forEach(note => {
                if (note.tags) {
                    note.tags.forEach(t => tags.add(t));
                }
            });
            renderSidebar();
        } else {
            // No search — fetch all tags
            await fetchTags();
        }

        renderNotes();
        renderPagination();
        updateMarquee(notes);
        updateRightColumn(notes);
    } catch (e) {
        console.error("Failed to fetch notes", e);
        if (render) {
            notesGrid.innerHTML = `<p style="color: var(--danger-color)">Не удалось подключиться к серверу.</p>`;
        }
    }
}

// Render Notes
function renderNotes() {
    notesGrid.innerHTML = '';

    if (notes.length === 0) {
        notesGrid.innerHTML = `<p style="color: var(--text-muted)">Записи не найдены.</p>`;
        return;
    }

    notes.forEach(note => {
        const div = document.createElement('div');

        // Random sticker style selection
        const colors = ['yellow', 'blue', 'green', 'pink', 'purple'];
        const randomColor = colors[Math.floor(Math.random() * colors.length)];
        const randomRotate = (Math.random() * 4 - 2).toFixed(1); // -2 to 2 degrees

        div.className = `note-card note-sticker sticker-${randomColor}`;
        div.style.setProperty('--sticker-rotate', `${randomRotate}deg`);

        const authorName = note.username ? note.username : 'Гость';
        div.innerHTML = `
            <h3>${escapeHtml(note.title)}</h3>
            <button class="delete-btn" onclick="deleteNote(${note.id})">&times;</button>
            <div class="note-author">👤 ${escapeHtml(authorName)}</div>
            <div class="date">${new Date(note.createdAt).toLocaleString()}</div>
            
            <div class="note-tags">
                ${note.tags ? note.tags.map(t => `<span class="tag-badge">${escapeHtml(t)}</span>`).join('') : ''}
            </div>
            
            <div class="body">${escapeHtml(note.content).replace(/\n/g, '<br>')}</div>
            
            ${note.reminders && note.reminders.length > 0 ?
                `<div class="note-tags">
                ${note.reminders.map(r => `<span class="reminder-badge">⏰ ${escapeHtml(r)}</span>`).join('')}
              </div>` : ''}
              
            ${note.fileIds && note.fileIds.length > 0 ?
                note.fileIds.map(fid => `
                <div class="attachment-badge" onclick="downloadFile('${fid}')">
                    📎 Attachment
                </div>
              `).join('') : ''}
        `;
        // Add cartoon sticker occasionally (30% chance)
        if (Math.random() < 0.3) {
            const decorators = ['cat', 'rocket', 'robot', 'star'];
            const randomDeco = decorators[Math.floor(Math.random() * decorators.length)];
            const decoDiv = document.createElement('div');
            decoDiv.className = `cartoon-decorator decorator-${randomDeco}`;
            div.appendChild(decoDiv);
        }
        div.addEventListener('click', (e) => {
            if (!e.target.classList.contains('delete-btn') && !e.target.classList.contains('attachment-badge')) {
                openModal(note);
            }
        });

        notesGrid.appendChild(div);
    });
}

// Render Sidebar (Tags)
function renderSidebar() {
    tagList.innerHTML = `<li class="${currentFilter === null ? 'active' : ''}" onclick="setFilter(null)">Последние 25 записей</li>`;
    Array.from(tags).sort().forEach(tag => {
        tagList.innerHTML += `<li class="${currentFilter === tag ? 'active' : ''}" onclick="setFilter('${escapeHtml(tag)}')">#${escapeHtml(tag)}</li>`;
    });
}

// Render Pagination
function renderPagination() {
    if (totalPages <= 1) {
        paginationControls.classList.add('hidden');
        return;
    }
    paginationControls.classList.remove('hidden');
    pageInfo.textContent = `Страница ${currentPage + 1} из ${totalPages}`;
    btnPrevPage.disabled = currentPage === 0;
    btnNextPage.disabled = currentPage >= totalPages - 1;
}

// API Helpers
window.deleteNote = async function (id) {
    if (!confirm('Вы уверены, что хотите удалить эту запись?')) return;
    try {
        await fetch(`${API_BASE}/notes/${id}`, { method: 'DELETE' });
        await fetchNotes();
    } catch (e) { console.error('Delete failed', e); }
};

window.setFilter = function (tag) {
    currentFilter = tag;
    currentPage = 0;
    fetchNotes();
};

window.downloadFile = function (fileId) {
    window.open(`${API_BASE}/files/${fileId}`, '_blank');
};

// Search Logic
let searchTimeout;
searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
        searchQuery = e.target.value;
        currentPage = 0;
        fetchNotes();
    }, 300);
});

searchTypeSelect.addEventListener('change', (e) => {
    searchType = e.target.value;
    if (searchQuery) {
        currentPage = 0;
        fetchNotes();
    }
});

// Pagination Events
btnPrevPage.addEventListener('click', () => {
    if (currentPage > 0) {
        currentPage--;
        fetchNotes();
    }
});

btnNextPage.addEventListener('click', () => {
    if (currentPage < totalPages - 1) {
        currentPage++;
        fetchNotes();
    }
});

// Modal Logic
function openModal(note = null) {
    currentNote = note;
    modal.classList.remove('hidden');

    if (note) {
        enterReadMode(note);
    } else {
        enterEditMode();
    }
}

function getFilenameFromId(fid) {
    if (fid && fid.includes('_')) {
        return fid.substring(fid.indexOf('_') + 1);
    }
    return 'Вложение';
}

function enterReadMode(note) {
    document.getElementById('modal-title').textContent = 'Просмотр записи';
    noteView.classList.remove('hidden');
    form.classList.add('hidden');
    btnEditNote.classList.remove('hidden');

    viewTitle.textContent = note.title;
    viewAuthor.textContent = `👤 ${note.username ? note.username : 'Гость'}`;
    viewDate.textContent = new Date(note.createdAt).toLocaleString();
    viewTags.innerHTML = note.tags ? note.tags.map(t => `<span class="tag-badge">#${escapeHtml(t)}</span>`).join('') : '';

    viewReminders.innerHTML = '';
    if (note.reminders && note.reminders.length > 0) {
        viewReminders.innerHTML = note.reminders.map(r => `<span class="reminder-badge">⏰ ${escapeHtml(r)}</span>`).join('');
    }

    viewContent.innerHTML = escapeHtml(note.content).replace(/\n/g, '<br>');

    viewAttachments.innerHTML = '';
    if (note.fileIds && note.fileIds.length > 0) {
        viewAttachments.innerHTML = '<h4>Вложения</h4>';
        note.fileIds.forEach(fid => {
            const div = document.createElement('div');
            div.className = 'attachment-badge';
            div.innerHTML = `📎 ${escapeHtml(getFilenameFromId(fid))}`;
            div.onclick = () => downloadFile(fid);
            viewAttachments.appendChild(div);
        });
    }
}

function enterEditMode() {
    const isNew = !currentNote;

    document.getElementById('modal-title').textContent = isNew ? 'Создать запись' : 'Редактировать запись';

    noteView.classList.add('hidden');
    form.classList.remove('hidden');
    btnEditNote.classList.add('hidden');

    document.getElementById('note-id').value = currentNote ? currentNote.id : '';
    inputTitle.value = currentNote ? currentNote.title : '';
    inputContent.value = currentNote ? currentNote.content : '';
    inputTags.value = currentNote && currentNote.tags ? currentNote.tags.join(' ') : '';

    // Set user select
    if (currentNote && currentNote.userId) {
        selectUser.value = currentNote.userId;
    } else if (isNew && currentUser) {
        selectUser.value = currentUser.id;
    } else {
        selectUser.value = '';
    }

    inputFile.value = '';
    newFiles = [];
    renderNewFilesList();

    // Show existing files with removal option
    editFilesList.innerHTML = '';
    if (currentNote && currentNote.fileIds && currentNote.fileIds.length > 0) {
        currentNote.fileIds.forEach(fid => {
            const div = document.createElement('div');
            div.className = 'edit-file-item';
            div.innerHTML = `
                <span>📎 ${escapeHtml(getFilenameFromId(fid))}</span>
                <span class="remove-file" title="Удалить вложение">&times;</span>
            `;
            div.querySelector('.remove-file').onclick = () => {
                currentNote.fileIds = currentNote.fileIds.filter(id => id !== fid);
                div.remove();
            };
            editFilesList.appendChild(div);
        });
    }
}

function closeModal() {
    modal.classList.add('hidden');
    currentNote = null;
    newFiles = []; // Clear new files on modal close
    renderNewFilesList(); // Update display
}

inputFile.addEventListener('change', (e) => {
    const files = Array.from(e.target.files);
    newFiles = [...newFiles, ...files];
    renderNewFilesList();
    inputFile.value = ''; // Reset to allow re-selecting same file
});

function renderNewFilesList() {
    newFilesList.innerHTML = '';
    if (newFiles.length > 0) {
        newFiles.forEach((file, index) => {
            const div = document.createElement('div');
            div.className = 'edit-file-item new-file-item';
            div.innerHTML = `
                <span>📎 ${escapeHtml(file.name)} <small>(готов к загрузке)</small></span>
                <span class="remove-file" title="Удалить">&times;</span>
            `;
            div.querySelector('.remove-file').onclick = () => {
                newFiles.splice(index, 1);
                renderNewFilesList();
            };
            newFilesList.appendChild(div);
        });
    }

    if (newFiles.length === 0) {
        fileStatus.textContent = 'Файлы не выбраны';
    } else {
        fileStatus.textContent = `Выбрано файлов: ${newFiles.length}`;
    }
}

btnNewNote.addEventListener('click', () => openModal());
btnCloseModal.addEventListener('click', closeModal);
btnCancel.addEventListener('click', closeModal);
btnEditNote.addEventListener('click', () => enterEditMode());

form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const id = document.getElementById('note-id').value;
    const title = inputTitle.value;
    const content = inputContent.value;
    const tagsArr = inputTags.value.split(/\s+/).map(t => t.trim()).filter(t => t);
    const selectedUserId = selectUser.value;

    try {
        let url = `${API_BASE}/notes`;
        let method = 'POST';
        const formData = new FormData();
        formData.append('title', title);
        formData.append('content', content);
        tagsArr.forEach(t => formData.append('tags', t));
        if (selectedUserId) {
            formData.append('userId', selectedUserId);
        }

        if (newFiles.length > 0) {
            newFiles.forEach(file => {
                formData.append('file', file);
            });
        }

        if (id) {
            method = 'PUT';
            url += `/${id}`;
            // If editing, use currentNote.fileIds (after possible removals)
            if (currentNote && currentNote.fileIds) {
                if (currentNote.fileIds.length === 0) {
                    formData.append('fileIds', ''); // Ensure key exists to signal empty list
                } else {
                    currentNote.fileIds.forEach(fid => formData.append('fileIds', fid));
                }
            }
        }

        const options = {
            method: method,
            body: formData
        };

        const response = await fetch(url, options);
        if (!response.ok) {
            throw new Error(`Server returned ${response.status}`);
        }

        const savedNote = await response.json();
        currentNote = savedNote; // Update current note reference

        await fetchNotes(); // Refresh list in background
        enterReadMode(savedNote); // Switch to read mode with updated data
    } catch (err) {
        console.error("Save failed", err);
        alert("Не удалось сохранить запись.");
    }
});

function updateMarquee(notes) {
    const today = new Date().toLocaleDateString('ru-RU'); // dd.mm.yyyy
    const todayShort = today.substring(0, 5); // dd.mm

    // Notes that have today's date or 'tomorrow' (for demo/testing)
    const todayNotes = notes.filter(n =>
        n.reminders && n.reminders.some(r => r.includes(today) || r.includes(todayShort) || r.toLowerCase().includes('tomorrow'))
    );

    if (todayNotes.length > 0) {
        marqueeContainer.classList.remove('hidden');
        document.body.style.paddingBottom = '40px';
        marqueeContent.innerHTML = todayNotes.map(n => `
            <div class="marquee-item" onclick="openNoteById(${n.id})">
                <span class="date-tag">СЕГОДНЯ</span>
                ${escapeHtml(n.title)}
            </div>
        `).join('');
    } else {
        marqueeContainer.classList.add('hidden');
        document.body.style.paddingBottom = '0';
    }
}

function updateRightColumn(notes) {
    // Notes that have a time format hh:mm
    const timedNotes = notes.filter(n =>
        n.reminders && n.reminders.some(r => /\d{1,2}:\d{2}/.test(r))
    );

    if (timedNotes.length > 0) {
        rightColumn.classList.remove('hidden');
        remindersList.innerHTML = timedNotes.map(n => {
            const timeMatch = n.reminders.find(r => /\d{1,2}:\d{2}/.test(r)).match(/\d{1,2}:\d{2}/)[0];
            return `
                <div class="reminder-item" onclick="openNoteById(${n.id})">
                    <span class="time">⏰ ${timeMatch}</span>
                    <span class="title">${escapeHtml(n.title)}</span>
                </div>
            `;
        }).join('');
    } else {
        rightColumn.classList.add('hidden');
    }
}

function checkDueReminders() {
    const now = new Date();
    const currentHourMin = now.getHours().toString().padStart(2, '0') + ':' +
        now.getMinutes().toString().padStart(2, '0');
    const currentDate = now.toLocaleDateString('ru-RU'); // dd.mm.yyyy

    notes.forEach(note => {
        if (!note.reminders) return;

        note.reminders.forEach(reminder => {
            // Typical format: "Reminder: HH:mm" or "Reminder: DD.MM.YYYY HH:mm"
            const timeMatch = reminder.match(/(\d{1,2}:\d{2})/);
            const dateMatch = reminder.match(/(\d{1,2}\.\d{1,2}\.\d{2,4})/);

            if (timeMatch) {
                const reminderTime = timeMatch[1].padStart(5, '0');
                const reminderDate = dateMatch ? dateMatch[1] : null;

                // If it's today (or no date specified, assuming daily/nearest) and it's exact minute
                const isToday = !reminderDate || reminderDate === currentDate || reminderDate === currentDate.substring(0, 5);

                if (isToday && reminderTime === currentHourMin) {
                    const reminderKey = `${note.id}-${reminderTime}`;
                    if (!triggeredReminders.has(reminderKey)) {
                        triggeredReminders.add(reminderKey);
                        showNotification(note, reminder);
                    }
                }
            }
        });
    });
}

function showNotification(note, reminderText) {
    if (Notification.permission === "granted") {
        new Notification("Напоминание!", {
            body: `${note.title}: ${reminderText}`,
            icon: "/favicon.ico" // Placeholder if no icon
        });
    } else if (Notification.permission !== "denied") {
        Notification.requestPermission().then(permission => {
            if (permission === "granted") {
                showNotification(note, reminderText);
            } else {
                alert(`НАПОМИНАНИЕ!\n\nЗапись: ${note.title}\n${reminderText}`);
            }
        });
    } else {
        alert(`НАПОМИНАНИЕ!\n\nЗапись: ${note.title}\n${reminderText}`);
    }
}

window.openNoteById = function (id) {
    const note = notes.find(n => n.id === id);
    if (note) {
        openModal(note);
    }
};

// Utility
function escapeHtml(unsafe) {
    return (unsafe || '').toString()
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

init();
