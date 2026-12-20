"""SEO + teaching copy for the Times Tables Trainer pages (/times-tables, /times-tables/<n>)."""

NAMES = ['', 'Uno', 'Twiggle', 'Trixie', 'Quaddle', 'Fivo', 'Hexie', 'Lucky', 'Octo', 'Nina', 'Tenzo', 'Elvo', 'Dozy']

TIPS = {
    1: ["Any number times 1 stays the same: 1 x 8 = 8.", "Use the 1 times table to warm up and build speed."],
    2: ["Times 2 is the same as doubling: 2 x 7 = 7 + 7 = 14.", "Every answer in the 2 times table is even."],
    3: ["Double the number, then add one more lot: 3 x 6 = 12 + 6 = 18.", "The digits of every answer add up to 3, 6 or 9."],
    4: ["Double, then double again: 4 x 7 -> 14 -> 28.", "Every answer in the 4 times table is even."],
    5: ["Times 10, then halve it: 5 x 8 = 80 / 2 = 40.", "Answers always end in 5 or 0."],
    6: ["Times 5, then add one more lot: 6 x 7 = 35 + 7 = 42.", "6 times an even number ends in that same digit: 6 x 4 = 24, 6 x 8 = 48."],
    7: ["Times 5 plus times 2: 7 x 8 = 40 + 16 = 56.", "Remember 5, 6, 7, 8: 56 = 7 x 8.", "Seven sevens are forty-nine."],
    8: ["Double three times: 8 x 6 -> 12 -> 24 -> 48.", "Answers go down by 2 in the last digit: 8, 16, 24, 32, 40."],
    9: ["Times 10, then take one lot away: 9 x 7 = 70 - 7 = 63.", "The digits of the answer add up to 9: 63 -> 6 + 3 = 9.",
        "Finger trick: hold up 10 fingers, fold down the 7th; 6 fingers left of it and 3 right gives 63."],
    10: ["Add a zero: 10 x 6 = 60.", "The 10 times table is the anchor for the 5, 9 and 11 tables."],
    11: ["Up to 9, repeat the digit: 11 x 4 = 44.", "Times 10 plus one more lot: 11 x 12 = 120 + 12 = 132."],
    12: ["Times 10 plus times 2: 12 x 7 = 70 + 14 = 84.", "12 x 12 = 144, which is called a gross."],
}

ORDER_HINT = "Most children learn the tables in this order: 2, 10, 5, then 3, 4, 11, then 6, 9, 8, 7 and 12."


def table_page(n):
    facts = [(n, k, n * k) for k in range(1, 13)]
    title = "%d Times Table Game - Free %d x Tables Practice for Kids" % (n, n)
    desc = ("Practise the %d times table with a free, adaptive game. Learn %d x 1 to %d x 12 with tips, "
            "a mastery tracker and a cute Numberling to collect. No sign up." % (n, n, n))
    faqs = [
        ("What is the %d times table?" % n,
         "The %d times table is: %s." % (n, ", ".join("%d x %d = %d" % f for f in facts))),
        ("What is the trick for the %d times table?" % n, " ".join(TIPS[n])),
        ("How can my child learn the %d times table fast?" % n,
         "Practise a few minutes a day. The game repeats the facts your child finds hardest, shows a dot "
         "picture and a tip when an answer is wrong, and moves from multiple choice to typing as facts get easier."),
    ]
    return {"n": n, "name": NAMES[n], "facts": facts, "tips": TIPS[n], "title": title, "description": desc,
            "h1": "%d Times Table Game" % n, "faqs": faqs, "path": "/times-tables/%d" % n}


def hub_page():
    return {
        "n": 0, "name": "", "facts": [], "tips": [],
        "title": "Times Tables Practice Game - Free Adaptive Multiplication Trainer",
        "description": ("Free times tables practice for kids: an adaptive multiplication game for the 1 to 12 times tables "
                        "with instant help, a progress report for parents and 12 Numberlings to collect."),
        "h1": "Times Tables Trainer",
        "path": "/times-tables",
        "faqs": [
            ("How does the times tables trainer adapt?",
             "Every fact (like 7 x 8) has its own memory level. Facts answered quickly and correctly come back less "
             "often; tricky facts come back sooner until they stick. This is called spaced repetition."),
            ("Is it free and safe for children?",
             "Yes. It is free, needs no account and stores progress only on your device."),
            ("Can parents and teachers see progress?",
             "Yes. The progress report shows a 12 x 12 mastery grid, accuracy, practice time, streaks and the "
             "trickiest facts, and it can be printed."),
            ("What order should times tables be learned in?", ORDER_HINT),
        ],
    }


def worksheet(n, seed=None, count=30):
    """Printable worksheet: mixed-order facts (both orders, some missing-factor) plus an answer key.

    n=0 means mixed 2-12. Deterministic for a given seed so the canonical page is stable for search.
    """
    import random
    rng = random.Random(seed if seed is not None else 1000 + n)
    tables = [n] if n else list(range(2, 13))
    # Deal from shuffled decks so every fact appears before any repeats.
    deck = []
    qs = []
    while len(qs) < count:
        if not deck:
            deck = [(t, k) for t in tables for k in range(1, 13)]
            rng.shuffle(deck)
        t, k = deck.pop()
        a, b = (t, k) if rng.random() < 0.5 else (k, t)
        kind = 'missing' if len(qs) >= count * 2 // 3 else 'product'
        if kind == 'product':
            qs.append({'text': '%d &times; %d =' % (a, b), 'answer': a * b, 'blank': True})
        else:
            qs.append({'text': '%d &times; ___ = %d' % (a, a * b), 'answer': b})
    label = ('%d times table' % n) if n else 'Mixed times tables (2 to 12)'
    title = ('%d Times Table Worksheet - Free Printable with Answers' % n) if n else \
        'Mixed Times Tables Worksheet - Free Printable with Answers'
    desc = ('Free printable %s worksheet: %d questions including missing-number problems, with an answer key. '
            'Print a new one any time.' % (label.lower(), count))
    return {'n': n, 'qs': qs, 'label': label, 'title': title, 'description': desc,
            'path': '/times-tables/%d/worksheet' % n if n else '/times-tables/worksheet'}
