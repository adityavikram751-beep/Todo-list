// ==================== STATE MANAGEMENT ====================
let state = {
    token: localStorage.getItem('token'),
    user: JSON.parse(localStorage.getItem('user')) || null,
    todos: [],
    socket: null,
    currentFilter: 'all',
    searchTerm: '',
    categoryFilter: 'all',
    priorityFilter: 'all',
    darkMode: localStorage.getItem('darkMode') === 'true',
    selectedTodos: new Set()
};

// ==================== DOM ELEMENTS ====================
const authContainer = document.getElementById('authContainer');
const appContainer = document.getElementById('appContainer');
const taskList = document.getElementById('taskList');
const totalSpan = document.getElementById('total-tasks');
const completedSpan = document.getElementById('completed-tasks');
const pendingSpan = document.getElementById('pending-tasks');
const highPrioritySpan = document.getElementById('high-priority');
const userNameSpan = document.getElementById('userName');
const userAvatar = document.getElementById('userAvatar');

// ==================== INITIALIZATION ====================
if (state.token && state.user) {
    showApp();
    initializeSocket();
    fetchTodos();
} else {
    showAuth();
}

applyDarkMode();

// ==================== AUTH FUNCTIONS ====================
function switchAuthTab(tab) {
    document.querySelectorAll('.auth-tab').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.auth-form').forEach(form => form.classList.remove('active'));
    
    if (tab === 'login') {
        document.querySelector('[onclick="switchAuthTab(\'login\')"]').classList.add('active');
        document.getElementById('loginForm').classList.add('active');
    } else if (tab === 'register') {
        document.querySelector('[onclick="switchAuthTab(\'register\')"]').classList.add('active');
        document.getElementById('registerForm').classList.add('active');
    }
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;

    try {
        showToast('Logging in...', 'info');
        
        const response = await fetch('http://localhost:5000/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Login failed');
        }

        state.token = data.token;
        state.user = data.user;
        
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));

        showToast('Login successful!', 'success');
        showApp();
        initializeSocket();
        fetchTodos();
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const name = document.getElementById('registerName').value;
    const email = document.getElementById('registerEmail').value;
    const password = document.getElementById('registerPassword').value;

    try {
        showToast('Creating account...', 'info');
        
        const response = await fetch('http://localhost:5000/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Registration failed');
        }

        showToast('Registration successful! Please verify your email.', 'success');
        switchAuthTab('login');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

function showForgotPassword() {
    document.querySelectorAll('.auth-form').forEach(form => form.classList.remove('active'));
    document.getElementById('forgotForm').classList.add('active');
}

async function handleForgotPassword(e) {
    e.preventDefault();
    const email = document.getElementById('forgotEmail').value;

    try {
        showToast('Sending reset link...', 'info');
        
        const response = await fetch('http://localhost:5000/api/auth/forgot-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Request failed');
        }

        showToast('Reset link sent to your email!', 'success');
        switchAuthTab('login');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

function logout() {
    if (state.socket) {
        state.socket.disconnect();
    }
    state.token = null;
    state.user = null;
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    showAuth();
}

// ==================== SOCKET.IO ====================
function initializeSocket() {
    if (!state.token) return;
    
    state.socket = io('http://localhost:5000');
    
    state.socket.on('connect', () => {
        console.log('Socket connected');
        state.socket.emit('join-user', state.user.id);
    });

    state.socket.on('todo-added', (todo) => {
        state.todos.unshift(todo);
        renderTasks();
        showToast('New task added!', 'info');
    });

    state.socket.on('todo-updated', (updatedTodo) => {
        state.todos = state.todos.map(t => 
            t._id === updatedTodo._id ? updatedTodo : t
        );
        renderTasks();
        showToast('Task updated', 'info');
    });

    state.socket.on('todo-deleted', (todoId) => {
        state.todos = state.todos.filter(t => t._id !== todoId);
        renderTasks();
        showToast('Task deleted', 'info');
    });

    state.socket.on('todos-bulk-deleted', (ids) => {
        state.todos = state.todos.filter(t => !ids.includes(t._id));
        renderTasks();
        showToast(`${ids.length} tasks deleted`, 'info');
    });

    state.socket.on('todos-bulk-updated', ({ ids, completed }) => {
        state.todos = state.todos.map(t => 
            ids.includes(t._id) ? { ...t, completed } : t
        );
        renderTasks();
        showToast(`${ids.length} tasks updated`, 'info');
    });

    state.socket.on('disconnect', () => {
        console.log('Socket disconnected');
    });
}

// ==================== API FUNCTIONS ====================
async function fetchTodos() {
    try {
        const params = new URLSearchParams({
            filter: state.currentFilter,
            search: state.searchTerm,
            category: state.categoryFilter,
            priority: state.priorityFilter
        });

        const response = await fetch(`http://localhost:5000/api/todos?${params}`, {
            headers: {
                'Authorization': `Bearer ${state.token}`
            }
        });

        if (!response.ok) {
            throw new Error('Failed to fetch todos');
        }

        state.todos = await response.json();
        renderTasks();
        updateStats();
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function addTask() {
    const title = document.getElementById('taskInput').value.trim();
    if (!title) return;

    const priority = document.getElementById('prioritySelect').value;
    const category = document.getElementById('categorySelect').value;
    const dueDate = document.getElementById('dueDateInput').value;

    try {
        const response = await fetch('http://localhost:5000/api/todos', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({
                title,
                priority,
                category,
                dueDate: dueDate || null
            })
        });

        if (!response.ok) {
            throw new Error('Failed to add task');
        }

        document.getElementById('taskInput').value = '';
        document.getElementById('dueDateInput').value = '';
        showToast('Task added!', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function toggleTodo(id, completed) {
    try {
        const response = await fetch(`http://localhost:5000/api/todos/${id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({ completed: !completed })
        });

        if (!response.ok) {
            throw new Error('Failed to update task');
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function deleteTodo(id) {
    if (!confirm('Delete this task?')) return;

    try {
        const response = await fetch(`http://localhost:5000/api/todos/${id}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${state.token}`
            }
        });

        if (!response.ok) {
            throw new Error('Failed to delete task');
        }

        showToast('Task deleted!', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function editTodo(id) {
    const todo = state.todos.find(t => t._id === id);
    if (!todo) return;

    const newTitle = prompt('Edit task title:', todo.title);
    if (!newTitle || newTitle.trim() === '') return;

    try {
        const response = await fetch(`http://localhost:5000/api/todos/${id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({ title: newTitle.trim() })
        });

        if (!response.ok) {
            throw new Error('Failed to edit task');
        }

        showToast('Task updated!', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function bulkComplete() {
    if (state.selectedTodos.size === 0) {
        showToast('Select tasks first', 'info');
        return;
    }

    try {
        const response = await fetch('http://localhost:5000/api/todos/bulk/complete', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({
                ids: Array.from(state.selectedTodos),
                completed: true
            })
        });

        if (!response.ok) {
            throw new Error('Failed to update tasks');
        }

        state.selectedTodos.clear();
        showToast('Tasks updated!', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function bulkDelete() {
    if (state.selectedTodos.size === 0) {
        showToast('Select tasks first', 'info');
        return;
    }

    if (!confirm(`Delete ${state.selectedTodos.size} tasks?`)) return;

    try {
        const response = await fetch('http://localhost:5000/api/todos/bulk/delete', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({
                ids: Array.from(state.selectedTodos)
            })
        });

        if (!response.ok) {
            throw new Error('Failed to delete tasks');
        }

        state.selectedTodos.clear();
        showToast('Tasks deleted!', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

// ==================== UI FUNCTIONS ====================
function showApp() {
    authContainer.style.display = 'none';
    appContainer.style.display = 'block';
    if (state.user) {
        userNameSpan.textContent = state.user.name;
        userAvatar.src = state.user.avatar || 'https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y';
    }
}

function showAuth() {
    authContainer.style.display = 'block';
    appContainer.style.display = 'none';
}

function renderTasks() {
    let filtered = state.todos;

    // Apply filters
    if (state.currentFilter === 'completed') {
        filtered = filtered.filter(t => t.completed);
    } else if (state.currentFilter === 'pending') {
        filtered = filtered.filter(t => !t.completed);
    }

    if (state.searchTerm) {
        const term = state.searchTerm.toLowerCase();
        filtered = filtered.filter(t => 
            t.title.toLowerCase().includes(term) || 
            (t.description && t.description.toLowerCase().includes(term))
        );
    }

    if (state.categoryFilter !== 'all') {
        filtered = filtered.filter(t => t.category === state.categoryFilter);
    }

    if (state.priorityFilter !== 'all') {
        filtered = filtered.filter(t => t.priority === state.priorityFilter);
    }

    taskList.innerHTML = filtered.map(todo => `
        <li class="${todo.completed ? 'completed' : ''} ${state.selectedTodos.has(todo._id) ? 'selected' : ''}" 
            onclick="toggleSelect('${todo._id}')"
            data-id="${todo._id}">
            <input type="checkbox" class="task-checkbox" 
                ${todo.completed ? 'checked' : ''} 
                onclick="event.stopPropagation(); toggleTodo('${todo._id}', ${todo.completed})">
            
            <div class="task-content">
                <div class="task-title">${escapeHtml(todo.title)}</div>
                
                ${todo.description ? `<div class="task-description">${escapeHtml(todo.description)}</div>` : ''}
                
                <div class="task-meta">
                    <span class="task-badge priority-${todo.priority}">
                        ${todo.priority.toUpperCase()}
                    </span>
                    
                    <span class="category-badge">
                        ${todo.category || 'personal'}
                    </span>
                    
                    ${todo.dueDate ? `
                        <span class="due-date">
                            📅 ${new Date(todo.dueDate).toLocaleDateString()}
                        </span>
                    ` : ''}
                </div>

                ${todo.tags && todo.tags.length > 0 ? `
                    <div class="tags">
                        ${todo.tags.map(tag => `<span class="tag">#${tag}</span>`).join('')}
                    </div>
                ` : ''}

                ${todo.subtasks && todo.subtasks.length > 0 ? `
                    <div class="subtasks">
                        ${todo.subtasks.map(sub => `
                            <div class="subtask">
                                <input type="checkbox" ${sub.completed ? 'checked' : ''} 
                                    onclick="event.stopPropagation()">
                                <span>${escapeHtml(sub.title)}</span>
                            </div>
                        `).join('')}
                    </div>
                ` : ''}
            </div>

            <div class="task-actions">
                <button class="edit-btn" onclick="event.stopPropagation(); editTodo('${todo._id}')">
                    <i class="fas fa-edit"></i>
                </button>
                <button class="delete-btn" onclick="event.stopPropagation(); deleteTodo('${todo._id}')">
                    <i class="fas fa-trash"></i>
                </button>
                <button class="share-btn" onclick="event.stopPropagation(); shareTodo('${todo._id}')">
                    <i class="fas fa-share-alt"></i>
                </button>
                <button class="more-btn" onclick="event.stopPropagation(); showMoreOptions('${todo._id}')">
                    <i class="fas fa-ellipsis-v"></i>
                </button>
            </div>
        </li>
    `).join('');
}

function updateStats() {
    const total = state.todos.length;
    const completed = state.todos.filter(t => t.completed).length;
    const pending = total - completed;
    const highPriority = state.todos.filter(t => t.priority === 'high' || t.priority === 'urgent').length;

    totalSpan.textContent = total;
    completedSpan.textContent = completed;
    pendingSpan.textContent = pending;
    highPrioritySpan.textContent = highPriority;
}

function filterTasks(filter) {
    state.currentFilter = filter;
    document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`filter-${filter}`).classList.add('active');
    fetchTodos();
}

function applyFilters() {
    state.categoryFilter = document.getElementById('categoryFilter').value;
    state.priorityFilter = document.getElementById('priorityFilter').value;
    fetchTodos();
}

function handleSearch(e) {
    state.searchTerm = e.target.value;
    fetchTodos();
}

function toggleSelect(id) {
    if (state.selectedTodos.has(id)) {
        state.selectedTodos.delete(id);
    } else {
        state.selectedTodos.add(id);
    }
    renderTasks();
}

function toggleDarkMode() {
    state.darkMode = !state.darkMode;
    localStorage.setItem('darkMode', state.darkMode);
    applyDarkMode();
}

function applyDarkMode() {
    if (state.darkMode) {
        document.body.classList.add('dark-mode');
        document.getElementById('darkModeToggle').textContent = '☀️';
    } else {
        document.body.classList.remove('dark-mode');
        document.getElementById('darkModeToggle').textContent = '🌙';
    }
}

function syncTodos() {
    fetchTodos();
    showToast('Syncing...', 'info');
}

function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.add('show');
    
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Share functionality (mock)
function shareTodo(id) {
    const todo = state.todos.find(t => t._id === id);
    if (todo) {
        prompt('Copy this link to share:', `https://todoapp.com/shared/${id}`);
    }
}

// More options
function showMoreOptions(id) {
    const todo = state.todos.find(t => t._id === id);
    if (!todo) return;

    const options = [
        'Add Description',
        'Add Tags',
        'Add Subtask',
        'Set Reminder',
        'Make Recurring',
        'Add Attachment'
    ];

    // This could be replaced with a modal
    const choice = prompt(
        `More options for "${todo.title}"\n\n` +
        options.map((opt, i) => `${i + 1}. ${opt}`).join('\n') +
        '\n\nEnter number:'
    );

    if (choice) {
        showToast('Feature coming soon!', 'info');
    }
}

// Event Listeners
document.getElementById('searchInput').addEventListener('input', handleSearch);
document.getElementById('darkModeToggle').addEventListener('click', toggleDarkMode);