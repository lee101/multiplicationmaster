var S = window.STATIC_URL || '';
var mainTheme = 'mm-theme';
gameon.loadSound(mainTheme, S + '/gameon/static/music/multiplication-master-theme1.mp3');
gameon.loadSound('score', S + '/gameon/static/music/star.mp3');
gameon.loadSound('win', S + '/gameon/static/music/winning-level.mp3');

function inIframe () {
    try {
        return window.self !== window.top;
    } catch (e) {
        return true;
    }
}


var views = new (function () {
    'use strict';
    var self = this;
    self.name = 'start';

    self.start = function () {
        self.name = 'start';
        $('.mm-background').html($('#start').html());
        mmDaily.renderMeta();
    };

    self.daily = function () {
        self.level(0, mmDaily.level());
    };

    self.quickPlay = function () {
        gameon.getUser(function (user) {
            var idx = Math.min(user.levels_unlocked || 0, LEVELS.length - 1);
            self.level(LEVELS[idx].id);
        });
    };

    self.options = function () {
        self.name = 'options';

        $('.mm-background').html($('#options').html());
        $('.back-btn').click(function () {
            self.start();
        });
    };

    self.difficulties = function () {
        self.name = 'difficulties';
        $('.mm-background').html($('#difficulties').html());
        $('.back-btn').click(function () {
            views.start();
        });

        gameon.getUser(function (user) {
            var difficultiesUnlocked = user.difficulties_unlocked;
            if (difficultiesUnlocked >= 1) {
                gameon.unlock('.mm-difficulty--' + MEDIUM);
            }
            if (difficultiesUnlocked >= 2) {
                gameon.unlock('.mm-difficulty--' + HARD);
            }
            if (difficultiesUnlocked >= 3) {
                gameon.unlock('.mm-difficulty--' + EXPERT);
            }
        });
    };

    self.levels = function (difficulty) {
        self.name = 'levels';
        var levelsSelf = this;

        var LevelLink = function (id, locked) {
            var self = this;

            self.locked = locked;
            self.id = id;
            self.stars = {
                render: function () {
                    return '';
                }
            };

            self.click = function () {
                views.level(self.id);
            };

            self.render = function () {
                if (self.locked) {
                    return '<button type="button" class="btn btn-danger btn-lg" disabled="disabled"><span class="glyphicon glyphicon-lock"></span></button>';
                }
                var output = ['<button type="button" class="btn btn-danger btn-lg">' + self.id];
                if (typeof self.stars !== 'undefined') {
                    output.push(' ' + self.stars.render());
                }
                output.push('</button>');
                return output.join('');
            }
        };
        var levels = DIFFICULTY_TO_LEVELS_MAP[difficulty];
        levelsSelf.levelsList = levels;
        $('.mm-background').html($('#levels').html());
        $('.back-btn').click(function () {
            views.difficulties();
        });
        gameon.getUser(function (user) {
            var tiles = [];
            var highScores = user.getHighScores();

            for (var i = 0; i < levels.length; i++) {
                var locked = true;
                if (user.levels_unlocked + 1 >= levels[i].id) {
                    locked = false;
                }

                var tile = new LevelLink(levels[i].id, locked);
                if (i < highScores.length) {
                    tile.stars = new gameon.Stars(levels[i].starrating, highScores[i].score);
                }
                tiles.push(tile);
            }
            levelsSelf.board = new gameon.Board(5, 5, tiles);
            levelsSelf.board.render('.mm-levels');
        });
        return levelsSelf;
    };


    self.level = function (id, override) {
        self.name = 'level';
        gameon.pauseAll();
        gameon.loopSound(mainTheme);

        var level = override || LEVELS[id - 1];
        var rng = level.daily ? mmDaily.rng(level.seed) : null;
        function seeded(fn) {
            return function () {
                if (!rng) return fn.apply(this, arguments);
                var orig = Math.random;
                Math.random = rng;
                try { return fn.apply(this, arguments); } finally { Math.random = orig; }
            };
        }
        var gameState = {};
        th('track', 'game_started', {game: 'multiplicationmaster', level: level.id, difficulty: level.difficulty});

        function construct() {

            var tiles = gameState.initialBoardTiles();
            gameState.board = new gameon.Board(level.width, level.height, tiles);
            $('.mm-background').html($('#level').html());

            gameState.board.render('.mm-level');
            gameState.destruct = function () {
                if (gameState.clock) {
                    if (typeof gameState.clock.destroy === 'function') {
                        gameState.clock.destroy();
                    } else {
                        gameState.clock.reset();
                    }
                }
                gameon.cleanBoards();
                gameon.pauseSound(mainTheme);
                gameState.destructed = true;
            };
            $('.back-btn').click(function () {
                gameState.destruct();
                if (level.daily) views.start(); else views.levels(level.difficulty);
            });
            gameState.starBar = new gameon.StarBar(level.starrating);

            gameon.renderVolumeTo('.mm-volume');
            gameState.starBar.render('.mm-starbar');

            gameState.equation = new gameState.Equation();
            gameState.endHandler = new gameState.EndHandler();
            gameState.endHandler.render();
            mmFeedback.intro(level);

        }

        gameState.solve = function (i, params) {
            var equation = level.solutions[i];
            if (equation.length === 3) {
                var a = params[0], b = params[1], op = equation[1];
                if (op === '+') return a + b;
                if (op === '-') return a - b;
                if (op === '*') return a * b;
                if (op === '/') return b !== 0 ? a / b : NaN;
            }
            return NaN;
        };

        gameState.initialBoardTiles = seeded(function () {

            var numTilesNeeded = level.width * level.height;

            gameState.numberLine = new gameon.math.NumberLine(level.low, level.high, level.precision);

            //search number line for matches.
            //TODO make this support arbitrarily long formula

            var generatedNumbers = [];

            var numPossibleNumbers = gameState.numberLine.length();
            numberFinder:
                for (var i = 0; i < numPossibleNumbers; i++) {
                    var x = gameState.numberLine.shuffledGet(i);
                    for (var j = 0; j < numPossibleNumbers; j++) {
                        var y = gameState.numberLine.shuffledGet2(j);

                        var foundMatch = false;
                        var z = 0;
                        for (var formulaNum = 0; formulaNum < level.solutions.length; formulaNum++) {
                            //try find z
                            z = gameState.solve(formulaNum, [x, y]);
                            if (gameState.numberLine.contains(z)) {
                                foundMatch = true;
                                break;
                            }
                            z = gameState.solve(formulaNum, [y, x]);
                            if (gameState.numberLine.contains(z)) {
                                foundMatch = true;
                                break;
                            }
                        }

                        if (foundMatch) {
                            generatedNumbers.push(x);
                            generatedNumbers.push(y);
                            generatedNumbers.push(z);
                            if (generatedNumbers.length >= numTilesNeeded) {
                                break numberFinder;
                            }
                            else {
                                gameState.numberLine.shuffle();
                                i = 0;
                                j = 0;
                                continue numberFinder;
                            }
                        }
                    }
                }

            var tiles = [];
            for (var i = 0; i < numTilesNeeded; i++) {

                var tile = new MainTile(generatedNumbers[i]);
                tiles.push(tile);
            }
            return gameon.shuffle(tiles);
        });

        gameState.newBoardTiles = seeded(function (numTilesNeeded) {

            gameState.numberLine = new gameon.math.NumberLine(level.low, level.high, level.precision);

            //search number line for matches.
            //TODO make this support arbitrarily long formula

            var currentNumbers = gameState.board.viewOfWhere(function (tile) {
                return tile.number;
            }, function (tile) {
                return tile.isTile();
            });

            var numTiles = currentNumbers.length();

            var generatedNumbers = [];
            numberFinder:
                for (var i = 0; i < numTiles; i++) {

                    var x = currentNumbers.shuffledGet(i);
                    for (var j = 0; j < numTiles; j++) {
                        var y = currentNumbers.shuffledGet2(j);

                        var foundMatch = false;
                        var z = 0;
                        for (var formulaNum = 0; formulaNum < level.solutions.length; formulaNum++) {
                            //try find z
                            z = gameState.solve(formulaNum, [x, y]);
                            if (gameState.numberLine.contains(z)) {
                                foundMatch = true;
                                break;
                            }
                            z = gameState.solve(formulaNum, [y, x]);
                            if (gameState.numberLine.contains(z)) {
                                foundMatch = true;
                                break;
                            }
                        }

                        if (foundMatch) {
                            generatedNumbers.push(z);
                            if (generatedNumbers.length >= numTilesNeeded) {
                                break numberFinder;
                            }
                            else {
                                currentNumbers.shuffle();
                                i = 0;
                                j = 0;
                                continue numberFinder;
                            }
                        }
                    }
                }

            var tiles = [];
            for (var i = 0; i < numTilesNeeded; i++) {

                var tile = new MainTile(generatedNumbers[i]);
                tiles.push(tile);
            }
            return gameon.shuffle(tiles);
        });

        gameState.EndHandler = function () {
            var endSelf = this;
            endSelf.moves = level.numMoves;
            endSelf.render = function () {
                if (level.numMoves) {
                    $('.mm-end-condition').html('<p>Moves: ' + endSelf.moves + '</p>');
                }
                else {
                    $('.mm-end-condition').html('<p>Time: <span class="gameon-clock"></span></p>');
                }
            };
            endSelf.setMoves = function (moves) {
                endSelf.moves = moves;
                if (moves <= 0) {
                    //todo settimeout so they can watch successanimation
                    endSelf.gameOver();
                    return;
                }
                endSelf.render();
            };
            endSelf.gameOver = function () {
                var score = gameState.starBar.getScore();
                if (!gameState.tracked) {
                    gameState.tracked = true;
                    th('track', 'game_completed', {game: 'multiplicationmaster', level: level.id, difficulty: level.difficulty, score: score, stars: gameState.starBar.numStars, won: gameState.starBar.hasWon()});
                }
                if (level.daily) {
                    gameState.dailyRecord = mmDaily.record(score, gameState.starBar.numStars);
                    gameState.destruct();
                    views.donelevel(gameState.starBar, level, gameState.dailyRecord);
                    return;
                }
                gameon.getUser(function (user) {
                    user.saveScore(level.id, score);
                    if (gameState.starBar.hasWon()) {
                        if (user.levels_unlocked < level.id) {
                            user.saveLevelsUnlocked(level.id);
                            var numLevels = DIFFICULTY_TO_LEVELS_MAP[level.difficulty].length;
                            if (user.levels_unlocked % numLevels === 0) {
                                user.saveDifficultiesUnlocked(user.difficulties_unlocked + 1);
                            }
                        }
                    }
                });
                gameState.destruct();
                views.donelevel(gameState.starBar, level);
            };
            if (!level.numMoves) {
                gameState.clock = gameon.clock(endSelf.gameOver, level.time);
                gameState.clock.start();
            }
        };

        gameState.setTileDeleted = function (y, x) {
            var tile = gameState.board.getTile(y, x);
            tile.deleted = true;
        };


        var MainTile = function (n) {
            var self = this;

            self.number = gameon.math.precisionRound(n, level.precision);//gameon.math.numberBetween(1, 9);
            self.selected = false;

            function syncTileClass() {
                var $el = gameState.board && gameState.board.getRenderedTile(self.yPos, self.xPos);
                if ($el && $el.length) {
                    var $btn = $el.is('button') ? $el : $el.find('button').first();
                    if ($btn.length) {
                        $btn.toggleClass('btn-warning', !!self.selected)
                            .toggleClass('btn-danger', !self.selected);
                        return;
                    }
                }
                self.reRender();
            }

            self.click = function () {
                self.selected = !self.selected;
                if (self.selected) {
                    if (gameState.equation.isFull()) {
                        self.selected = false;
                        return;
                    }
                    var hasWorked = gameState.equation.addTile(self.yPos, self.xPos, self);
                    if (!hasWorked) {
                        syncTileClass();
                    }
                }
                else {
                    gameState.equation.removeTile(self.yPos, self.xPos, self);
                    syncTileClass();
                }
            };

            self.unselect = function () {

            };

            self.render = function () {
                var btnStyle = 'btn btn-danger btn-lg';
                if (self.selected) {
                    btnStyle = 'btn btn-warning btn-lg';
                }
                if (self.locked) {
                    return '<button type="button" class="' + btnStyle + '" disabled="disabled"><span class="glyphicon glyphicon-lock"></span></button>';
                }
                return '<button type="button" class="' + btnStyle + '">' + self.number + '</button>';
            };
        };

        gameState.Equation = function () {
            var self = this;

            var OperatorTile = function (op) {
                var self = this;
                self.operator = op;

                self.formatOperator = function () {
                    if (self.operator === '*') {
                        return '<span class="mm-equation__operator-icon glyphicon glyphicon-remove"></span>';
                    }
                    if (self.operator === '/') {
                        return '÷';
                    }
                    return self.operator;
                };
                self.render = function () {
                    return '<p class="mm-equation__operator">' + self.formatOperator() + '</button>';
                };

                self.getOperator = function () {
                    if (self.operator === '=') {
                        // floating point equality hack,
                        // will need to do something to support > and <= operators instead of just ==
                        return '-';
                    }
                    return self.operator;
                };
            };

            self.construct = function () {
                self.numOperatorTiles = 0;
                var tiles = [];

                for (var i = 0; i < level.formula.length; i++) {
                    if (level.formula[i][0] === 'x') {
                        tiles.push({});
                    }
                    else {
                        tiles.push(new OperatorTile(level.formula[i]));
                        self.numOperatorTiles++;
                    }
                }

                self.board = new gameon.Board(5, 1, tiles);

                self.board.render('.mm-equation');
            };

            self.getScore = function (num) {
                var str = '' + num;
                var number = +str.replace('.', '');
                if (!number) {
                    return 1;
                }
                return Math.abs(number);
            };

            function rejectEquation() {
                var tiles = self.board.tiles.slice();
                var a = tiles[0].number, b = tiles[2].number, c = tiles[4].number, op = tiles[1].operator;
                var lhs = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : (b !== 0 ? a / b : NaN);
                var shown = gameon.math.precisionRound(lhs, level.precision);
                var sym = op === '*' ? '\u00d7' : op === '/' ? '\u00f7' : op === '-' ? '\u2212' : '+';
                var msg = isFinite(lhs) && Math.abs(shown - lhs) < 0.00001 ?
                    a + ' ' + sym + ' ' + b + ' = ' + shown + ', not ' + c :
                    a + ' ' + sym + ' ' + b + ' does not make ' + c;
                mmFeedback.bad(msg);
                setTimeout(function () {
                    if (gameState.destructed) return;
                    for (var i = 0; i < tiles.length; i++) {
                        var t = tiles[i];
                        if (typeof t.oldY === 'undefined') continue;
                        var main = gameState.board.getTile(t.oldY, t.oldX);
                        if (main && main.selected) main.click();
                    }
                }, 650);
            }

            function evalCurrentEquation() {
                var tiles = self.board.tiles;
                if (tiles.length === 5) {
                    var a = tiles[0].number, b = tiles[2].number, c = tiles[4].number;
                    var op1 = tiles[1].operator, op2 = tiles[3].operator;
                    if (typeof a !== 'number' || typeof b !== 'number' || typeof c !== 'number') return false;
                    var lhs = NaN;
                    if (op1 === '+') lhs = a + b;
                    else if (op1 === '-') lhs = a - b;
                    else if (op1 === '*') lhs = a * b;
                    else if (op1 === '/') lhs = b !== 0 ? a / b : NaN;
                    if (op2 === '=') return Math.abs(lhs - c) < 0.00001;
                }
                return false;
            }

            self.addTile = function (y, x, tile) {
                var success = false;
                //find new tile pos
                var newTilePos = 0;
                var tiles = self.board.tiles;
                for (var i = 0; i < tiles.length; i++) {
                    if (typeof tiles[i]['render'] === 'undefined') {
                        newTilePos = i;
                        break;
                    }
                }
                var numVal = tile.number;
                var tileCopy = {
                    number: numVal,
                    selected: true,
                    oldY: y,
                    oldX: x,
                    click: tile.click,
                    render: function () {
                        return '<button type="button" class="btn btn-warning btn-lg">' + numVal + '</button>';
                    }
                };
                self.board.setTile(0, newTilePos, tileCopy);
                tileCopy.reRender();
                if (self.isFull()) {
                    success = evalCurrentEquation();
                    if (!success) rejectEquation();
                }
                if (success) {

                    var currentMovesScore = 0;
                    var totalNumTilesDeleted = 0;
                    for (var i = 0; i < tiles.length; i++) {
                        var t = tiles[i];
                        if (typeof t['getOperator'] === 'undefined') {
                            currentMovesScore += self.getScore(t.number);
                            gameState.setTileDeleted(t.oldY, t.oldX);
                            totalNumTilesDeleted++;
                        }
                    }
                    var newTiles = gameState.newBoardTiles(totalNumTilesDeleted);

                    self.board.removeWhere(function (t) {
                        return typeof t['getOperator'] === 'undefined';
                    });

                    gameState.starBar.addMoveScoring(currentMovesScore);
                    mmFeedback.good(currentMovesScore);
                    gameState.board.falldown(newTiles);
                    if (!level.time) {
                        gameState.endHandler.setMoves(gameState.endHandler.moves - 1);
                    }
                    var oldMainThemePos = gameon.getSoundPosition(mainTheme);
                    gameon.playSound('score', function () {
                        // some mobiles can only play one sound at once
                        if (!gameState.destructed && !gameon.isPlaying(mainTheme)) {
                            gameon.loopSoundAtPosition(mainTheme, oldMainThemePos);
                        }
                    });

                    if (gameState.starBar.hasFullScore()) {
                        if (!level.time) {
                            gameState.starBar.addMovesBonus(gameState.endHandler.moves);
                        }
                        else {
                            gameState.starBar.addTimeBonus(level.time, gameState.clock.seconds);
                        }
                        gameState.endHandler.gameOver();
                    }
                }
                return success;
            };

            self.isFull = function () {
                return self.board.isFull();
            };

            /**
             * Gets the formula on the board as a string eg '1+1==2'
             * @returns {string}
             */
            self.getFormula = function () {
                var formula = '';
                var tiles = self.board.tiles;
                for (var i = 0; i < tiles.length; i++) {
                    var tile = tiles[i];
                    if (typeof tile['getOperator'] !== 'undefined') {
                        formula += tile.getOperator();
                    }
                    else {
                        formula += '(' + tile.number + ')';
                    }
                }
                return formula;
            };

            self.removeTile = function (oldY, oldX) {
                self.board.removeWhere(function (tile) {
                    return tile.oldX === oldX && tile.oldY === oldY;
                });
            };
            self.construct();
            return self;
        };
        construct();
        return gameState;
    };
    self.donelevel = function (starBar, level, daily) {

        $('.mm-background').html($('#donelevel').html());
        starBar.render('.mm-starbar');
        if (daily) {
            mmDaily.renderResult($('.mm-daily-result'), daily);
            $('#mm-next-level').parent().hide();
            $('#mm-replay').parent().removeClass('left').addClass('text-center');
            $('#mm-replay').text('Retry daily').click(function () {
                self.daily();
            });
            window.mmShare = {daily: daily};
            gameon.loopSound(starBar.numStars >= 1 ? 'win' : 'score');
            return;
        }

        var $button = $('#mm-next-level');
        if (starBar.hasWon()) {
            $button.removeAttr('disabled');
            $button.find('.glyphicon-lock').remove();
            $button.click(function () {
                self.nextLevel(level);
            });
        }
        if (self.isLastLevel(level)) {
            $button.hide();
        }
        $('#mm-replay').click(function () {
            self.level(level.id);
        });
        if (starBar.numStars == 0) {
            $('.mm-end-message p').html('Play Again!');
        }
        else if (starBar.numStars == 1) {
            $('.mm-end-message p').html('Good!');
        }
        else if (starBar.numStars == 2) {
            $('.mm-end-message p').html('Great!');
        }
        if (starBar.movesBonus) {
            $('.mm-bonus-message').append(
                    starBar.movesBonus.moves + ' Moves left! <br /> ' +
                    starBar.movesBonus.averageScorePerMove + ' Points per move! <br />' +
                    'Moves Bonus: ' + starBar.movesBonus.moves + ' <i class="fa fa-times"></i> ' +
                    starBar.movesBonus.averageScorePerMove + ' <i class="fa fa-times"></i> 2 = ' + starBar.movesBonus.bonus +
                    ' Points!'
            );

        }
        else if (starBar.timeBonus) {
            $('.mm-bonus-message').append(
                    starBar.timeBonus.averageScorePerMove + ' Points per move! <br/>' +
                    starBar.timeBonus.averageNumMovesPerSecond + ' Moves per second! <br />' +
                    starBar.timeBonus.timeLeft + ' Seconds left! <br />' +
                    'Time Bonus: ' +
                    starBar.timeBonus.averageScorePerMove + ' <i class="fa fa-times"></i> ' +
                    starBar.timeBonus.averageNumMovesPerSecond + ' <i class="fa fa-times"></i> ' +
                    starBar.timeBonus.timeLeft + ' <i class="fa fa-times"></i> 2 = ' + starBar.timeBonus.bonus +
                    ' Points!'
            );
        }
        if (starBar.numStars >= 1 && self.isLastLevel(level)) {
            $('.mm-end-message p').append(' <br /> Congratulations You have Won The Game!!!');
        }
        if (starBar.numStars >= 1) {
            gameon.loopSound('win');
        }
        window.mmShare = {level: level.id, score: starBar.getScore(), stars: starBar.numStars};
        var $ad = $('.mm-responsivead-bottom').show();
        var ins = $ad.find('ins.adsbygoogle')[0];
        if (ins && !ins.getAttribute('data-adsbygoogle-status') && ins.offsetWidth > 0) {
            try { (adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
        }
    };

    self.isLastLevel = function (lvl) {
        return lvl.id === LEVELS[LEVELS.length - 1].id;
    };
    self.nextLevel = function (level) {
        self.level(level.id + 1);
    };

    return self;
})();

var mmFeedback = (function () {
    var timer = null;
    var TIP_KEY = 'mm_tip_done';
    function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
    function show(text, cls, ms) {
        var $f = $('.mm-feedback');
        $f.removeClass('mm-feedback--bad mm-feedback--good mm-feedback--tip').addClass(cls).text(text);
        clearTimeout(timer);
        if (ms) timer = setTimeout(function () { $f.text('').removeClass(cls); }, ms);
    }
    function pulse(cls) {
        var $e = $('.mm-equation');
        $e.removeClass('mm-eq-wrong mm-eq-good');
        void ($e[0] && $e[0].offsetWidth);
        $e.addClass(cls);
        setTimeout(function () { $e.removeClass(cls); }, 600);
    }
    return {
        intro: function (level) {
            var op = level.formula[1];
            var sym = op === '*' ? '\u00d7' : op === '/' ? '\u00f7' : op === '-' ? '\u2212' : '+';
            if (level.daily) return show('Daily challenge: same starting board for everyone today. ' + level.numMoves + ' moves.', 'mm-feedback--tip', 0);
            if (!store(TIP_KEY)) show('Tap two numbers, then their answer: \u25a1 ' + sym + ' \u25a1 = \u25a1', 'mm-feedback--tip', 0);
        },
        bad: function (msg) {
            show(msg, 'mm-feedback--bad', 1800);
            pulse('mm-eq-wrong');
            if (navigator.vibrate) { try { navigator.vibrate(40); } catch (e) {} }
        },
        good: function (points) {
            store(TIP_KEY, '1');
            show('+' + points + ' points', 'mm-feedback--good', 1200);
            pulse('mm-eq-good');
        }
    };
})();

var mmDaily = (function () {
    var KEY = 'mm_daily_v1';
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function today() { return dayKey(new Date()); }
    function yesterday() { var d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); }
    function load() {
        try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
    }
    function save(st) { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
    function hash(str) {
        var h = 2166136261;
        for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        return h >>> 0;
    }
    function currentStreak(st) {
        return st.last === today() || st.last === yesterday() ? (st.streak || 0) : 0;
    }
    var api = {
        today: today,
        rng: function (seed) {
            var a = seed >>> 0;
            return function () {
                a = (a + 0x6D2B79F5) >>> 0;
                var t = a;
                t = Math.imul(t ^ (t >>> 15), t | 1);
                t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            };
        },
        level: function () {
            var base = null;
            for (var i = 0; i < LEVELS.length; i++) {
                if (LEVELS[i].formula[1] === '*' && LEVELS[i].numMoves) { base = LEVELS[i]; break; }
            }
            var lvl = $.extend(true, {}, base);
            lvl.daily = true;
            lvl.day = today();
            lvl.seed = hash('mm-daily-' + lvl.day);
            lvl.low = 1;
            lvl.high = 30;
            lvl.numMoves = 12;
            lvl.time = 0;
            lvl.starrating = [150, 220, 290, 360];
            return lvl;
        },
        record: function (score, stars) {
            var st = load(), t = today();
            if (st.last !== t) {
                st.streak = st.last === yesterday() ? (st.streak || 0) + 1 : 1;
                st.last = t;
                st.best = 0;
                st.tries = 0;
            }
            st.tries = (st.tries || 0) + 1;
            var isBest = score > (st.best || 0);
            if (isBest) st.best = score;
            st.longest = Math.max(st.longest || 0, st.streak);
            save(st);
            return {day: t, score: score, stars: stars, best: st.best, isBest: isBest, streak: st.streak, longest: st.longest, tries: st.tries};
        },
        renderMeta: function () {
            var st = load(), s = currentStreak(st), $m = $('.mm-daily-meta');
            if (st.last === today()) $m.text('Best today ' + st.best + ' \u00b7 ' + s + ' day streak');
            else if (s) $m.text('Keep your ' + s + ' day streak');
            else $m.text('New board every day');
        },
        renderResult: function ($el, r) {
            $el.empty().removeAttr('hidden')
                .append($('<h2/>').text('Daily challenge ' + r.day))
                .append($('<p/>').text('Score ' + r.score + (r.isBest && r.tries > 1 ? ' \u00b7 new best today' : ' \u00b7 best today ' + r.best)))
                .append($('<p class="mm-daily-streak"/>').text(r.streak + ' day streak' + (r.longest > r.streak ? ' \u00b7 longest ' + r.longest : '')))
                .append($('<p class="mm-daily-next"/>').text('A new board unlocks at midnight.'));
        }
    };
    return api;
})();

$(document).ready(function () {
    mmDaily.renderMeta();
    $('.mm-hide-btn').click(function () {
        $(this).parent().hide();
    });
});
