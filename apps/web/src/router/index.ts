import { createRouter, createWebHistory } from 'vue-router'
import { currentUser, isAuthReady, fetchCurrentUser, isSuperAdmin } from '../lib/auth'
import LoginView from '../views/LoginView.vue'
import DashboardView from '../views/DashboardView.vue'
import UsersView from '../views/UsersView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: LoginView, meta: { guestOnly: true } },
    { path: '/', name: 'dashboard', component: DashboardView, meta: { requiresAuth: true } },
    { path: '/users', name: 'users', component: UsersView, meta: { requiresAuth: true, superAdminOnly: true } },
  ],
})

router.beforeEach(async (to) => {
  if (!isAuthReady.value) {
    await fetchCurrentUser()
  }

  if (to.meta.requiresAuth && !currentUser.value) {
    return { name: 'login' }
  }

  if (to.meta.guestOnly && currentUser.value) {
    return { name: 'dashboard' }
  }

  if (to.meta.superAdminOnly && !isSuperAdmin.value) {
    return { name: 'dashboard' }
  }
})

export default router