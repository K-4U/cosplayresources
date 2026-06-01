import type {AppModule} from '../types'
import CommentsDashboardCard from './components/CommentsDashboardCard.vue'
import CommunityGuestCard from './components/CommunityGuestCard.vue'
import CommentsProfileSection from './components/CommentsProfileSection.vue'

export const CommentModule = {
  key: 'Comment',
  slug: 'comments',
  category: 'community',
  publicRead: true,
  adminAccess: true,
  enabled: () => true,
  getActions: () => ['read', 'create', 'update', 'delete', 'admin'] as const,
  frontPageComponent: CommentsDashboardCard,
  guestFrontPageComponent: CommunityGuestCard,
  profileComponent: CommentsProfileSection,
} satisfies AppModule
