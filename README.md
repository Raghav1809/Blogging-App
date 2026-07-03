# Blogging Platform

A simple full-stack blog platform with user registration, login, posts, and comments.

## Features

- User registration and login with JSON Web Tokens (JWT)
- Create, edit, delete blog posts
- Comment on posts
- SQLite database persistence
- RESTful backend API with Express
- Static frontend served from `public/`

## Getting started

1. Open a terminal in this project folder.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the application:

   ```bash
   npm run dev
   ```

4. Open your browser at `http://localhost:4000`

## Project structure

- `server.js` - Express backend, authentication, API routes
- `public/` - front-end UI served by the server
- `db.sqlite` - local SQLite database file (created automatically)

## Notes

- The app stores authentication tokens in `localStorage`.
- Use the registration form to create a new account before publishing posts or commenting.
- If you want to change the JWT secret or server port, add a `.env` file with:

  ```env
  PORT=4000
  JWT_SECRET=your-secret-key
  ```
