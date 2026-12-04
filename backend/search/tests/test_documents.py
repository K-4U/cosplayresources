from conftest import TAGS, news_doc, profile_doc, store_doc, tip_doc
from search_core.documents import author_name


def test_tip_doc_has_tag_names_first_image_and_a_plain_excerpt():
    doc = tip_doc({
        'id': 'tip-1', 'title': 'Smooth EVA', 'content': '# Heading\n\nUse **contact cement**.',
        'imageKeys': ['a.jpg', 'b.jpg'], 'tagIds': ['t-foam', 'missing'], 'requiredMaterials': ['Heat gun'], 'published': True,
    }, TAGS)
    assert doc.status == 'live' and doc.image_key == 'a.jpg'
    assert doc.excerpt == 'Heading Use contact cement.'
    assert doc.match_tags == 'EVA Foam'
    assert 'Heat gun' in doc.match_body


def test_store_doc_uses_the_host_as_subtitle_and_the_favicon_not_the_preview_as_image():
    doc = store_doc({'id': 's1', 'name': 'Foam Shop', 'url': 'https://www.foam.example/shop', 'published': True,
                     'faviconUrl': 'f.ico', 'screenshotKey': 'shot.png'}, TAGS)
    assert doc.subtitle == 'foam.example' and doc.image_key == 'f.ico'
    assert store_doc({'id': 's2', 'name': 'No icon', 'screenshotKey': 'shot.png'}, TAGS).image_key is None


def test_profile_is_always_live_titled_by_nickname_and_keeps_pronouns_out():
    doc = profile_doc({'userId': 'u1', 'username': 'worldbuilder', 'nickname': 'Wendy', 'bio': 'I make armour',
                       'profilePic': 'p.png', 'pronouns': 'she/her', 'socialLinks': '{}'})
    assert doc.status == 'live' and doc.title == 'Wendy' and doc.subtitle == 'worldbuilder'
    assert 'she/her' not in repr(doc)
    assert profile_doc({'userId': 'u2', 'username': 'solo'}).subtitle is None


def test_news_excerpt_falls_back_from_summary_to_content():
    assert news_doc({'id': 'n1', 'title': 'T', 'content': 'Body text', 'published': True}).excerpt == 'Body text'


def test_a_tip_snippet_reads_materials_then_text_as_sentences():
    doc = tip_doc({'id': 't', 'title': 'T', 'requiredMaterials': ['EVA foam', 'Heat gun'], 'content': 'Use **cement**.', 'published': True}, TAGS)
    assert doc.snippet_text == 'EVA foam, Heat gun. Use cement.'
    assert tip_doc({'id': 't', 'title': 'T', 'content': 'Only text', 'published': True}, TAGS).snippet_text == 'Only text'


def test_a_tip_hit_names_its_author_by_nickname_else_username():
    authors = {'u1': author_name({'username': 'worldbuilder', 'nickname': 'Wendy'}), 'u2': author_name({'username': 'solo', 'nickname': ' '})}
    assert authors == {'u1': 'Wendy', 'u2': 'solo'}
    assert author_name({}) is None
    tip = {'id': 't', 'title': 'T', 'published': True}
    assert tip_doc({**tip, 'owner': 'u1'}, TAGS, authors).to_hit(1.0)['author'] == 'Wendy'
    # An unknown owner (a deleted profile) or no authors at all: no author key, the row just has no "By" line.
    assert 'author' not in tip_doc({**tip, 'owner': 'gone'}, TAGS, authors).to_hit(1.0)
    assert 'author' not in tip_doc(tip, TAGS).to_hit(1.0)
    assert 'author' not in store_doc({'id': 's', 'name': 'S', 'owner': 'u1'}, TAGS).to_hit(1.0)


def test_a_tip_and_a_store_keep_their_raw_facts_and_nothing_empty():
    tip = tip_doc({'id': 't', 'title': 'T', 'skillLevel': 2, 'timeRequired': 'short', 'budgetImpact': None, 'readingMinutes': 3,
                   'published': True}, TAGS)
    assert tip.facts == {'skillLevel': 2, 'timeRequired': 'short', 'readingMinutes': 3}
    store = store_doc({'id': 's', 'name': 'S', 'priceRange': 'budget', 'shippingTime': 'several_days', 'shipFrom': ['eu', 'us'],
                       'published': True}, TAGS)
    assert store.facts == {'priceRange': 'budget', 'shippingTime': 'several_days', 'shipFrom': ['eu', 'us']}
    assert store_doc({'id': 's', 'name': 'S', 'shipFrom': []}, TAGS).facts == {}
    assert profile_doc({'userId': 'u'}).facts == {} and news_doc({'id': 'n', 'title': 'N'}).facts == {}


def test_a_hit_has_the_facts_and_the_passage_around_the_words():
    doc = store_doc({'id': 's', 'name': 'S', 'description': 'word ' * 60 + 'resin casting supplies ' + 'word ' * 60,
                     'priceRange': 'budget', 'published': True}, TAGS)
    hit = doc.to_hit(1.0, ['resin'])
    assert hit['priceRange'] == 'budget' and 'shippingTime' not in hit
    assert 'resin casting' in hit['excerpt'] and hit['excerpt'].startswith('…')
    assert doc.to_hit(1.0, ['nothere'])['excerpt'] == doc.excerpt  # a title or tag match: the start of the text
    assert doc.to_hit(1.0)['excerpt'] == doc.excerpt
