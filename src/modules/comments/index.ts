import type {AppModule} from '../types'
import CommentsDashboardCard from './components/CommentsDashboardCard.vue'
import CommunityGuestCard from './components/CommunityGuestCard.vue'
import CommentsProfileSection from './components/CommentsProfileSection.vue'
import commentNotifications from './notifications'

export const CommentModule = {
  key: 'Comment',
  slug: 'comments',
  icon: 'mdi:comment-outline',
    groupActions: {
        Unauthenticated: ['read'],
        User: ['create', 'update:own', 'delete:own'],
        Moderator: ['update', 'delete'],
    },
  enabled: () => true,
  frontPageComponent: CommentsDashboardCard,
  guestFrontPageComponent: CommunityGuestCard,
  profileComponent: CommentsProfileSection,
  notifications: commentNotifications,
} satisfies AppModule
