"""Source-reviewed, first-person museum narratives; never original quotations."""
from pathlib import Path
import json, re, unicodedata

ROOT = Path(__file__).resolve().parent
TOPICS = {
    'earlyLife': ('Early life', ['child', 'early', 'birth', 'born', 'family', 'parent', 'father', 'mother', 'grow', 'grew', 'youth', 'school', 'upbringing', '童年', '家庭', '成长', '出生', '小时候']),
    'technique': ('Football technique', ['technique', 'skill', 'training', 'train', 'style', 'position', 'role', 'keeper', 'defend', 'attack', 'dribbl', 'shoot', 'finish', 'passing', 'tactic', 'footed', 'footwork', 'score', 'scoring', 'goals', 'free kick', 'penalt', 'volley', 'heading', 'pace', 'speed', 'left foot', 'right foot', '技术', '技巧', '守门', '门将', '位置', '训练', '防守', '进攻', '进球', '踢球']),
    'clubs': ('Club memories', ['club', 'team', 'represent', 'transfer', '俱乐部', '球队', '效力']),
    'journey': ('Winning journey', ['journey', 'struggle', 'setback', 'injur', 'challenge', 'career', 'win', 'won', 'award', 'ballon', 'golden', 'year', 'achiev', 'story', 'tell me', 'about you', '历程', '获奖', '金球', '生涯', '奋斗']),
}

def select_topic(question):
    q = ''.join(c for c in unicodedata.normalize('NFKD', question.lower()) if not unicodedata.combining(c))
    for topic, (_, words) in TOPICS.items():
        if any(word in q for word in words):
            return topic, True
    return 'journey', False

def answer_question(player_id, question):
    if not isinstance(question, str) or not question.strip() or len(question) > 2000:
        raise ValueError('Please enter a question of 1–2000 characters.')
    catalogue = json.loads((ROOT/'public/data/museum-narratives.json').read_text('utf-8'))
    player = catalogue['players'].get(player_id)
    if not player:
        raise ValueError('Please select a researched player from the museum.')
    topic, matched = select_topic(question)
    entry = player['topics'][topic]
    voice = entry.get('voice', {})
    audio_url = voice.get('url', '')
    if not re.fullmatch(r'/media/generated-voice/[a-f0-9]{32}\.wav', audio_url):
        voice = {}; audio_url = None
    return {
        'answer': entry['answer'], 'playerId': player_id, 'topic': topic,
        'topicLabel': TOPICS[topic][0], 'mode': 'researched-first-person-narrative',
        'speaker': 'FIRST-PERSON RECONSTRUCTION · NOT AN ORIGINAL QUOTATION',
        'sources': entry['sources'], 'model': None, 'voice': voice,
        'audioUrl': audio_url, 'syntheticVoice': voice.get('status') == 'ready',
        'scopeNote': '' if matched else 'This question is outside the four researched topics. The documented winning journey is shown below; it does not establish an answer to your specific question.',
    }
