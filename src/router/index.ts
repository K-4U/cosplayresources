import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue'),
    },
    {
      path: '/resources',
      name: 'resources',
      component: () => import('../views/ResourcesView.vue'),
    },
    {
      path: '/resources/add',
      name: 'resources-add',
      component: () => import('../views/AddResourceView.vue'),
    },
    {
      path: '/resources/:id',
      name: 'resource-details',
      component: () => import('../views/ResourceDetailView.vue'),
    },
    {
      path: '/tips',
      name: 'tips',
      component: () => import('../views/TipsView.vue'),
    },
    {
      path: '/tips/add',
      name: 'tips-add',
      component: () => import('../views/AddTipView.vue'),
    },
    {
      path: '/tips/:id',
      name: 'tip-details',
      component: () => import('../views/TipDetailView.vue'),
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/ProfileView.vue'),
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('../views/AdminView.vue'),
    },
  ],
})

export default router
