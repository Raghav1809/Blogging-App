const api = {
  register: '/api/auth/register',
  login: '/api/auth/login',
  me: '/api/auth/me',
  posts: '/api/posts'
};

const state = {
  token: localStorage.getItem('blog_token'),
  user: null,
};

const dom = {
  registerForm: document.getElementById('register-form'),
  loginForm: document.getElementById('login-form'),
  logoutButton: document.getElementById('logout-button'),
  createPostForm: document.getElementById('create-post-form'),
  currentUser: document.getElementById('current-user'),
  userPanel: document.getElementById('user-panel'),
  authSection: document.getElementById('auth-forms'),
  postCreator: document.getElementById('post-creator'),
  postsList: document.getElementById('posts-list'),
  message: document.getElementById('message'),
  postTemplate: document.getElementById('post-template')
};

function showMessage(text, danger = false) {
  dom.message.textContent = text;
  dom.message.style.background = danger ? '#fee2e2' : '#eff6ff';
  dom.message.style.borderColor = danger ? '#fecaca' : '#bfdbfe';
}

function clearMessage() {
  dom.message.textContent = '';
}

function saveAuth(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem('blog_token', token);
  updateUiForAuth();
}

function logout() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('blog_token');
  updateUiForAuth();
}

function updateUiForAuth() {
  if (state.user) {
    dom.userPanel.classList.remove('hidden');
    dom.authSection.classList.add('hidden');
    dom.postCreator.classList.remove('hidden');
    dom.currentUser.textContent = state.user.username;
  } else {
    dom.userPanel.classList.add('hidden');
    dom.authSection.classList.remove('hidden');
    dom.postCreator.classList.add('hidden');
    dom.currentUser.textContent = '';
  }
}

async function fetchJson(url, options = {}) {
  const headers = options.headers || {};
  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }
  headers['Content-Type'] = 'application/json';

  const response = await fetch(url, { ...options, headers });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

async function loadCurrentUser() {
  if (!state.token) return;
  try {
    const data = await fetchJson(api.me);
    state.user = data.user;
    updateUiForAuth();
  } catch (error) {
    logout();
  }
}

async function loadPosts() {
  try {
    const posts = await fetchJson(api.posts);
    dom.postsList.innerHTML = '';

    if (posts.length === 0) {
      dom.postsList.textContent = 'No posts yet. Create the first one!';
      return;
    }

    posts.forEach((post) => {
      const clone = dom.postTemplate.content.cloneNode(true);
      const article = clone.querySelector('.post-card');
      const titleEl = clone.querySelector('.post-title');
      const authorEl = clone.querySelector('.post-author');
      const dateEl = clone.querySelector('.post-date');
      const countEl = clone.querySelector('.comment-count');
      const contentEl = clone.querySelector('.post-content');
      const actionsEl = clone.querySelector('.post-actions');
      const commentsSection = clone.querySelector('.comments-section');
      const commentsList = clone.querySelector('.comments-list');
      const commentForm = clone.querySelector('.comment-form');

      titleEl.textContent = post.title;
      authorEl.textContent = post.author;
      dateEl.textContent = new Date(post.created_at).toLocaleString();
      countEl.textContent = `${post.comments_count} comment${post.comments_count === 1 ? '' : 's'}`;
      contentEl.textContent = post.content;

      if (state.user) {
        const toggleButton = document.createElement('button');
        toggleButton.textContent = 'Show Comments';
        toggleButton.className = 'action-button';
        toggleButton.addEventListener('click', async () => {
          if (commentsSection.classList.contains('hidden')) {
            await showComments(post.id, commentsList);
            commentsSection.classList.remove('hidden');
            toggleButton.textContent = 'Hide Comments';
          } else {
            commentsSection.classList.add('hidden');
            toggleButton.textContent = 'Show Comments';
          }
        });
        actionsEl.appendChild(toggleButton);
      }

      if (state.user && state.user.username === post.author) {
        const editButton = document.createElement('button');
        editButton.textContent = 'Edit';
        editButton.className = 'action-button';
        editButton.addEventListener('click', () => openEditForm(post, clone));
        actionsEl.appendChild(editButton);

        const deleteButton = document.createElement('button');
        deleteButton.textContent = 'Delete';
        deleteButton.className = 'action-button danger';
        deleteButton.addEventListener('click', async () => await deletePost(post.id));
        actionsEl.appendChild(deleteButton);
      }

      commentForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const commentInput = commentForm.querySelector('textarea[name="comment"]');
        const content = commentInput.value.trim();
        if (!content) return;
        try {
          await fetchJson(`${api.posts}/${post.id}/comments`, {
            method: 'POST',
            body: JSON.stringify({ content })
          });
          commentInput.value = '';
          await showComments(post.id, commentsList);
          showMessage('Comment posted successfully.');
        } catch (error) {
          showMessage(error.message, true);
        }
      });

      dom.postsList.appendChild(clone);
    });
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function showComments(postId, commentsList) {
  commentsList.innerHTML = '';
  try {
    const data = await fetchJson(`${api.posts}/${postId}`);
    data.comments.forEach((comment) => {
      const card = document.createElement('div');
      card.className = 'comment-card';
      card.innerHTML = `
        <div class="comment-author">
          <span><strong>${comment.author}</strong></span>
          <span class="comment-meta">${new Date(comment.created_at).toLocaleString()}</span>
        </div>
        <div>${comment.content}</div>
      `;
      commentsList.appendChild(card);
    });
  } catch (error) {
    commentsList.textContent = 'Unable to load comments.';
  }
}

function openEditForm(post, clone) {
  const overlay = document.createElement('div');
  overlay.className = 'edit-overlay';
  overlay.innerHTML = `
    <div class="edit-card">
      <h3>Edit Post</h3>
      <form id="edit-post-form">
        <label>Title</label>
        <input type="text" name="title" value="${escapeHtml(post.title)}" required />
        <label>Content</label>
        <textarea name="content" rows="5" required>${escapeHtml(post.content)}</textarea>
        <div class="edit-actions">
          <button type="submit">Save</button>
          <button type="button" id="cancel-edit">Cancel</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.querySelector('#cancel-edit').addEventListener('click', () => overlay.remove());
  overlay.querySelector('#edit-post-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const title = form.title.value.trim();
    const content = form.content.value.trim();

    try {
      await fetchJson(`${api.posts}/${post.id}`, {
        method: 'PUT',
        body: JSON.stringify({ title, content })
      });
      overlay.remove();
      showMessage('Post updated successfully.');
      loadPosts();
    } catch (error) {
      showMessage(error.message, true);
    }
  });
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function deletePost(postId) {
  if (!confirm('Delete this post?')) return;
  try {
    await fetchJson(`${api.posts}/${postId}`, { method: 'DELETE' });
    showMessage('Post deleted successfully.');
    loadPosts();
  } catch (error) {
    showMessage(error.message, true);
  }
}

dom.registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  const form = event.target;
  const username = form.username.value.trim();
  const password = form.password.value;

  try {
    const data = await fetchJson(api.register, {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    saveAuth(data.token, data.user);
    form.reset();
    showMessage('Registered and logged in successfully.');
    loadPosts();
  } catch (error) {
    showMessage(error.message, true);
  }
});

dom.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  const form = event.target;
  const username = form.username.value.trim();
  const password = form.password.value;

  try {
    const data = await fetchJson(api.login, {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    saveAuth(data.token, data.user);
    form.reset();
    showMessage('Logged in successfully.');
    loadPosts();
  } catch (error) {
    showMessage(error.message, true);
  }
});

dom.logoutButton.addEventListener('click', () => {
  logout();
  showMessage('Logged out.');
});

dom.createPostForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  const form = event.target;
  const title = form.title.value.trim();
  const content = form.content.value.trim();

  try {
    await fetchJson(api.posts, {
      method: 'POST',
      body: JSON.stringify({ title, content })
    });
    form.reset();
    showMessage('Post published successfully.');
    loadPosts();
  } catch (error) {
    showMessage(error.message, true);
  }
});

(async function init() {
  updateUiForAuth();
  await loadCurrentUser();
  await loadPosts();
})();
