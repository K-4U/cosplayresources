from conftest import TAGS, news_doc, profile_doc, store_doc, tip_doc


def test_tip_doc_has_tag_names_first_image_and_a_plain_excerpt():
    doc = tip_doc({
        'id': 'tip-1', 'title': 'Smooth EVA', 'content': '# Heading\n\nUse **contact cement**.',
        'imageKeys': ['a.jpg', 'b.jpg'], 'tagIds': ['t-foam', 'missing'], 'requiredMaterials': ['Heat gun'], 'published': True,
    }, TAGS)
    assert doc.status == 'live' and doc.image_key == 'a.jpg'
    assert doc.excerpt == 'Heading Use contact cement.'
    assert doc.match_tags == 'EVA Foam'
    assert 'Heat gun' in doc.match_body


def test_store_doc_uses_the_host_as_subtitle():
    doc = store_doc({'id': 's1', 'name': 'Foam Shop', 'url': 'https://www.foam.example/shop', 'published': True, 'faviconUrl': 'f.ico'}, TAGS)
    assert doc.subtitle == 'foam.example' and doc.image_key == 'f.ico'


def test_profile_is_always_live_titled_by_nickname_and_keeps_pronouns_out():
    doc = profile_doc({'userId': 'u1', 'username': 'worldbuilder', 'nickname': 'Wendy', 'bio': 'I make armour',
                       'profilePic': 'p.png', 'pronouns': 'she/her', 'socialLinks': '{}'})
    assert doc.status == 'live' and doc.title == 'Wendy' and doc.subtitle == 'worldbuilder'
    assert 'she/her' not in repr(doc)
    assert profile_doc({'userId': 'u2', 'username': 'solo'}).subtitle is None


def test_news_excerpt_falls_back_from_summary_to_content():
    assert news_doc({'id': 'n1', 'title': 'T', 'content': 'Body text', 'published': True}).excerpt == 'Body text'
