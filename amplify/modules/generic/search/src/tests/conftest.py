from search_core.documents import news_doc, profile_doc, store_doc, tip_doc
from search_core.visibility import Caller

GUEST = Caller()
MEMBER = Caller(sub='user-1')
MODERATOR = Caller(sub='mod-1', groups=['Moderator'])
ADMIN = Caller(sub='admin-1', groups=['Admin'])

TAGS = {'t-foam': 'EVA Foam', 't-paint': 'Painting'}

__all__ = ['GUEST', 'MEMBER', 'MODERATOR', 'ADMIN', 'TAGS', 'news_doc', 'profile_doc', 'store_doc', 'tip_doc']
