import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { pickLocalizedText } from '@aws-gamify/shared';

const STORAGE_KEY = 'livequiz:lang';

const MESSAGES = {
  en: {
    langName: 'English',
    // Landing
    liveQuizBadge: 'Live Interactive Quiz',
    landingTitlePre: 'Ready to',
    landingTitleHighlight: 'Play Live?',
    landingSubtitle:
      'Look at the big screen for the room code, pick your nickname, and answer fast to climb the leaderboard.',
    roomCodePlaceholder: 'ROOM CODE',
    nicknamePlaceholder: 'Your Nickname (max 18)',
    joinGame: 'Join Game',
    joiningRoom: 'Joining Room...',
    enterRoomCodeError: 'Enter the 6-character room code shown on stage.',

    // Host
    hostStudioBadge: 'Host Studio',
    hostTitlePre: 'Start a',
    hostTitleHighlight: 'Live Quiz',
    hostSubtitle:
      'Give your quiz a name in English and/or French and enter your host passcode to open your control panel.',
    eventTitleEnPlaceholder: 'Event Title (English)',
    eventTitleFrPlaceholder: 'Event Title (French — optional)',
    hostPasscodeRequired: 'Host Passcode',
    hostPasscodeOptional: 'Host Passcode (Optional locally)',
    enterHostPasscodeError: 'Enter your Host Passcode to create a quiz.',
    createQuizBtn: 'Create Quiz',
    openingStudio: 'Opening Studio...',

    // Play
    playerController: 'Player Controller',
    roomPrefix: 'Room',
    joinLiveQuizTitle: 'Join Live Quiz',
    pickNicknamePlaceholder: 'Pick a nickname (max 18)',
    enterNicknameError: 'Please enter a nickname',
    waitingHostOpen: 'Waiting for Host to Open Room...',
    quizAlreadyStarted: 'Quiz Already Started',
    joinQuizBtn: 'Join Quiz',
    joining: 'Joining...',
    waitingRoom: 'Waiting Room',
    connected: 'Connected',
    reconnecting: 'Reconnecting...',
    youreIn: "You're In!",
    watchBigScreen: 'Watch the Big Screen',
    spotSavedBody:
      'Your spot is saved. Keep your screen on—your 4 answer buttons will pop up as soon as the host starts.',
    startingSoon: 'Starting Soon',
    questionOf: ({ current, total }) => `Question ${current} / ${total}`,
    eyesOnScreen: 'Eyes on the screen! Get ready...',
    waitingQuestion1: 'Connected! Waiting for Question 1...',
    buttonsUnlockHint: 'Buttons unlock as soon as the reading timer finishes.',
    lockedInBanner: 'Locked In — Waiting for results...',
    correctResult: 'Correct!',
    timesUpResult: "Time's Up!",
    incorrectResult: 'Not Quite!',
    streakBadge: ({ count }) => `🔥 Streak x${count}`,
    totalScoreLabel: ({ score }) => `Total: ${score} pts`,
    rankFirst: '👑 Rank #1 — You are leading the room!',
    rankBehind: ({ rank, pts, name, aboveRank }) =>
      `Rank #${rank} — ${pts} pts behind ${name} (#${aboveRank})`,
    gameOver: 'Game Over',
    placedRank: ({ rank }) => `You Placed #${rank}!`,
    thanksForPlaying: 'Thanks for Playing!',
    finalScore: 'FINAL SCORE',
    accuracy: 'ACCURACY',
    bestStreak: 'BEST STREAK',
    playersLabel: 'PLAYERS',

    // Stage
    stageUnavailable: 'Stage Unavailable',
    settingUp: 'Setting Up...',
    joinNow: 'Join Now',
    soundOn: '🔊 Sound On',
    soundOff: '🔇 Sound Off',
    roomCodeLabel: 'ROOM CODE',
    loadingQr: 'Loading QR...',
    playerWordSingular: 'Player',
    playerWordPlural: 'Players',
    readySuffix: 'Ready',
    waitingHostLobby: 'Waiting for the host to open registration...',
    scanQrPrompt: 'Scan the QR code or enter the code above on your phone to join!',
    liveBadge: 'Live',
    connectingBadge: 'Connecting...',
    doorsLocked: 'Doors Locked — Starting in a Moment',
    eyesUpTitle: 'Eyes Up! Question 1 Is Coming Up',
    playersConnectedCount: ({ connected, total }) => `${connected} / ${total} players connected`,
    finalWinners: 'Final Winners',
    congratulations: 'Congratulations!',
    replayCeremony: '↻ Replay Ceremony',
    showFullRankings: '📊 Full Rankings',
    backToPodium: '🏆 Back to Podium',
    championLabel: 'CHAMPION',
    runnerUpLabel: '2ND PLACE',
    thirdPlaceLabel: '3RD PLACE',
    honorableMentions: 'Top Runners-Up',
    gradeMaster: 'Grade S • Master',
    gradeExpert: 'Grade A • Expert',
    gradeSolid: 'Grade B • Solid',
    gradeChallenger: 'Grade C • Challenger',
    fullFinalRankingsTitle: 'Complete Final Standings',
    rightSuffix: 'right',
    top5Standings: ({ q, total }) => `Top 5 Standings — After Q${q} / ${total}`,
    showAnswerBreakdown: 'Show Answer Breakdown',
    noScoresYet: 'No scores recorded yet.',
    readTheScreen: 'Read the Screen!',
    secondsLeft: ({ secs }) => `⏱ ${secs}s left`,
    showTop5: 'Show Top 5 Leaderboard',
    answeredCount: ({ answered, total }) => `${answered} / ${total} answered`,
    loadingQuestion: 'Loading question...',

    // Admin
    hostAccessRequired: 'Host Access Required',
    hostAccessHint:
      'Ask the main host to send you the Co-Host Link, or paste your host token below.',
    pasteHostTokenPlaceholder: 'Paste host token...',
    openHostPanel: 'Open Host Panel',
    hostPanel: 'Host Panel',
    liveSync: 'Live Sync',
    openBigScreen: 'Open Big Screen ↗',
    copyPlayerLink: 'Copy Player Link',
    inviteCohost: 'Invite Co-Host',
    copied: 'Copied!',
    stageControl: 'Stage Control',
    keyboardHint: 'Press Space or → anytime to move the show forward.',
    updating: 'Updating...',
    endQuizBtn: 'End Quiz & Show Winners',
    joinedStat: 'Joined',
    onlineNowStat: 'Online Now',
    answeredStat: 'Answered',
    whatsOnStage: "What's On Stage",
    currentTop5: 'CURRENT TOP 5',
    lobbyOpenHint: 'Players can scan the QR code on the Big Screen right now.',
    lobbyFrozenHint: 'Room is locked. Click "Start Question 1" whenever everyone is looking at the screen!',
    draftHint: 'Edit your questions on the right, then click "Open Lobby" when ready.',
    questionsTitle: ({ count }) => `Questions (${count})`,
    bulkImport: 'Bulk Import',
    closeImport: 'Close Import',
    sampleQuestions: 'Sample Questions',
    translateAllEnToFr: 'Auto-Translate EN → FR',
    translateAllFrToEn: 'Auto-Translate FR → EN',
    translating: 'Translating...',
    unsavedEdits: 'Unsaved edits',
    savedQuestionsCount: ({ count }) => `Saved ${count} questions`,
    translatedAllNotice: 'Translated questions updated! Review and click Save Questions.',
    importAndSave: 'Import & Save Questions',
    importHint:
      'Supports plain JSON or bilingual JSON ({ "text": { "en": "...", "fr": "..." } }). Pick source language below to auto-translate missing fields on import:',
    autoTranslateOnImport: 'Auto-translate missing language on import',
    importSourceEn: 'Import text is English (fill French)',
    importSourceFr: 'Import text is French (fill English)',
    questionHeader: ({ num }) => `Question #${num}`,
    timeLabel: 'Time:',
    removeBtn: 'Remove',
    bilingualReady: 'EN + FR Ready',
    missingFr: 'Needs FR',
    missingEn: 'Needs EN',
    autoTranslateQuestionEnFr: '✨ Fill FR from EN',
    autoTranslateQuestionFrEn: '✨ Fill EN from FR',
    questionPromptEnPlaceholder: 'Question in English...',
    questionPromptFrPlaceholder: 'Question in French...',
    optionEnPlaceholder: 'Option (English)...',
    optionFrPlaceholder: 'Option (French)...',
    addQuestion: '+ Add Question',
    saveQuestions: 'Save Questions',
    stateLabels: {
      DRAFT: '1. Preparing Quiz',
      LOBBY_OPEN: '2. Players Joining',
      LOBBY_FROZEN: '3. Ready to Start',
      QUESTION_PREVIEW: 'Reading Time (3s)',
      QUESTION_ACTIVE: 'Answering Live',
      QUESTION_REVEAL: 'Showing Results',
      PODIUM_FINAL: '4. Final Winners',
    },
    actions: {
      OPEN_LOBBY: 'Open Lobby (Let Players Join)',
      FREEZE_LOBBY: 'Lock Room & Get Ready',
      START_QUESTION_FIRST: 'Start Question 1',
      UNLOCK_ANSWERS: 'Unlock Answers Now',
      REVEAL_ANSWER: 'Stop Timer & Show Results',
      FINISH_GAME: 'Show Final Winners',
      NEXT_QUESTION: ({ num }) => `Next Question (#${num})`,
    },

    // Errors
    errors: {
      REGISTRATION_CLOSED:
        'Registration is closed for this room. Only already-registered players can reconnect.',
      NICKNAME_TAKEN: 'This nickname is already taken. Please choose another one.',
      NICKNAME_INVALID: 'Please enter a valid text nickname.',
      NICKNAME_TOO_SHORT: 'Nickname must be at least 2 valid characters.',
      NICKNAME_PROFANE: 'Please choose an event-appropriate nickname.',
      SESSION_NOT_FOUND: 'Room code not found. Double-check the projector screen.',
      INVALID_HOST_KEY: 'Wrong host passcode. Please check and try again.',
      HOST_KEY_NOT_CONFIGURED: 'Server is missing ADMIN_ACCESS_KEY in environment variables.',
      TRANSLATION_UNAVAILABLE:
        'Auto-translation service is unreachable right now. You can type the translation directly.',
      REACTION_TOO_FAST: 'Tap registered too fast — please wait for the question.',
      QUESTION_EXPIRED: 'Time ran out before your answer arrived.',
      DEFAULT: 'Something went wrong. Please try again.',
    },
  },

  fr: {
    langName: 'Français',
    // Landing
    liveQuizBadge: 'Quiz Interactif en Direct',
    landingTitlePre: 'Prêt à',
    landingTitleHighlight: 'Jouer en Direct ?',
    landingSubtitle:
      'Regardez le grand écran pour le code de la salle, choisissez un pseudo unique et répondez vite pour grimper au classement.',
    roomCodePlaceholder: 'CODE SALLE',
    nicknamePlaceholder: 'Votre pseudo (18 max)',
    joinGame: 'Rejoindre le Quiz',
    joiningRoom: 'Connexion...',
    enterRoomCodeError: 'Entrez le code à 6 caractères affiché sur le grand écran.',

    // Host
    hostStudioBadge: 'Espace Animateur',
    hostTitlePre: 'Lancer un',
    hostTitleHighlight: 'Quiz en Direct',
    hostSubtitle:
      'Donnez un titre à votre événement (anglais et/ou français) et entrez le code animateur pour ouvrir votre panneau de contrôle.',
    eventTitleEnPlaceholder: "Titre de l'événement (Anglais)",
    eventTitleFrPlaceholder: "Titre de l'événement (Français — optionnel)",
    hostPasscodeRequired: 'Code secret animateur',
    hostPasscodeOptional: 'Code animateur (optionnel en local)',
    enterHostPasscodeError: 'Entrez votre code secret animateur pour créer un quiz.',
    createQuizBtn: 'Créer le Quiz',
    openingStudio: 'Ouverture...',

    // Play
    playerController: 'Manette Joueur',
    roomPrefix: 'Salle',
    joinLiveQuizTitle: 'Rejoindre le Quiz',
    pickNicknamePlaceholder: 'Choisissez un pseudo (18 max)',
    enterNicknameError: 'Veuillez entrer un pseudo',
    waitingHostOpen: "En attente de l'ouverture par l'animateur...",
    quizAlreadyStarted: 'Le quiz a déjà commencé',
    joinQuizBtn: 'Entrer dans la salle',
    joining: 'Connexion...',
    waitingRoom: "Salle d'attente",
    connected: 'Connecté',
    reconnecting: 'Reconnexion...',
    youreIn: 'Vous êtes inscrit !',
    watchBigScreen: 'Regardez le Grand Écran',
    spotSavedBody:
      'Votre place est réservée. Gardez votre écran allumé : les 4 boutons apparaîtront dès que le quiz démarre.',
    startingSoon: 'Début imminent',
    questionOf: ({ current, total }) => `Question ${current} / ${total}`,
    eyesOnScreen: "Regardez l'écran ! Préparez-vous...",
    waitingQuestion1: 'Connecté ! En attente de la question 1...',
    buttonsUnlockHint: 'Les boutons se déverrouillent dès la fin du temps de lecture.',
    lockedInBanner: 'Réponse enregistrée — En attente des résultats...',
    correctResult: 'Bonne réponse !',
    timesUpResult: 'Temps écoulé !',
    incorrectResult: 'Raté !',
    streakBadge: ({ count }) => `🔥 Série x${count}`,
    totalScoreLabel: ({ score }) => `Total : ${score} pts`,
    rankFirst: '👑 1re place — Vous êtes en tête !',
    rankBehind: ({ rank, pts, name, aboveRank }) =>
      `Rang #${rank} — ${pts} pts derrière ${name} (#${aboveRank})`,
    gameOver: 'Fin du Quiz',
    placedRank: ({ rank }) => `Vous terminez #${rank} !`,
    thanksForPlaying: 'Merci d’avoir joué !',
    finalScore: 'SCORE FINAL',
    accuracy: 'PRÉCISION',
    bestStreak: 'MEILLEURE SÉRIE',
    playersLabel: 'JOUEURS',

    // Stage
    stageUnavailable: 'Écran indisponible',
    settingUp: 'Préparation...',
    joinNow: 'Rejoignez maintenant',
    soundOn: '🔊 Son activé',
    soundOff: '🔇 Son coupé',
    roomCodeLabel: 'CODE DE LA SALLE',
    loadingQr: 'Génération du QR...',
    playerWordSingular: 'Joueur',
    playerWordPlural: 'Joueurs',
    readySuffix: 'prêts',
    waitingHostLobby: "En attente de l'ouverture des inscriptions par l'animateur...",
    scanQrPrompt: 'Scannez le QR code ou entrez le code ci-dessus sur votre téléphone !',
    liveBadge: 'En direct',
    connectingBadge: 'Connexion...',
    doorsLocked: 'Inscriptions fermées — Démarrage imminent',
    eyesUpTitle: 'Regardez le grand écran ! La question 1 arrive',
    playersConnectedCount: ({ connected, total }) => `${connected} / ${total} joueurs connectés`,
    finalWinners: 'Podium Final',
    congratulations: 'Félicitations !',
    replayCeremony: '↻ Rejouer le podium',
    showFullRankings: '📊 Classement complet',
    backToPodium: '🏆 Retour au podium',
    championLabel: 'CHAMPION',
    runnerUpLabel: '2E PLACE',
    thirdPlaceLabel: '3E PLACE',
    honorableMentions: 'Mentions honorables',
    gradeMaster: 'Mention S • Maître',
    gradeExpert: 'Mention A • Expert',
    gradeSolid: 'Mention B • Solide',
    gradeChallenger: 'Mention C • Challenger',
    fullFinalRankingsTitle: 'Classement final complet',
    rightSuffix: 'bonnes rép.',
    top5Standings: ({ q, total }) => `Top 5 — Après Q${q} / ${total}`,
    showAnswerBreakdown: 'Voir les statistiques',
    noScoresYet: 'Aucun score enregistré pour le moment.',
    readTheScreen: 'Lisez la question !',
    secondsLeft: ({ secs }) => `⏱ ${secs}s`,
    showTop5: 'Afficher le Top 5',
    answeredCount: ({ answered, total }) => `${answered} / ${total} réponses`,
    loadingQuestion: 'Chargement de la question...',

    // Admin
    hostAccessRequired: 'Accès Animateur Requis',
    hostAccessHint:
      "Demandez le lien Co-Animateur à l'organisateur principal, ou collez votre jeton ci-dessous.",
    pasteHostTokenPlaceholder: 'Coller le jeton animateur...',
    openHostPanel: 'Ouvrir le Panneau',
    hostPanel: 'Panneau Animateur',
    liveSync: 'Synchro Live',
    openBigScreen: 'Ouvrir Grand Écran ↗',
    copyPlayerLink: 'Copier lien Joueur',
    inviteCohost: 'Inviter Co-Animateur',
    copied: 'Copié !',
    stageControl: 'Contrôle du Direct',
    keyboardHint: 'Appuyez sur Espace ou → à tout moment pour passer à l’étape suivante.',
    updating: 'Mise à jour...',
    endQuizBtn: 'Terminer et afficher le Podium',
    joinedStat: 'Inscrits',
    onlineNowStat: 'En ligne',
    answeredStat: 'Réponses',
    whatsOnStage: "À l'écran actuellement",
    currentTop5: 'TOP 5 ACTUEL',
    lobbyOpenHint: 'Les participants peuvent scanner le QR code sur le grand écran.',
    lobbyFrozenHint: 'Salle verrouillée. Lancez la question 1 dès que tout le monde est prêt !',
    draftHint: 'Préparez vos questions à droite, puis cliquez sur « Ouvrir les inscriptions ».',
    questionsTitle: ({ count }) => `Questions (${count})`,
    bulkImport: 'Import JSON',
    closeImport: 'Fermer Import',
    sampleQuestions: 'Questions exemples',
    translateAllEnToFr: 'Auto-Traduire EN → FR',
    translateAllFrToEn: 'Auto-Traduire FR → EN',
    translating: 'Traduction...',
    unsavedEdits: 'Modifications non enregistrées',
    savedQuestionsCount: ({ count }) => `${count} questions enregistrées`,
    translatedAllNotice: 'Traductions générées ! Vérifiez puis cliquez sur Enregistrer.',
    importAndSave: 'Importer et Enregistrer',
    importHint:
      'Accepte du JSON simple ou bilingue ({ "text": { "en": "...", "fr": "..." } }). Choisissez la langue source pour traduire automatiquement :',
    autoTranslateOnImport: 'Traduire automatiquement la langue manquante',
    importSourceEn: 'Le JSON est en anglais (générer le français)',
    importSourceFr: "Le JSON est en français (générer l'anglais)",
    questionHeader: ({ num }) => `Question n°${num}`,
    timeLabel: 'Durée :',
    removeBtn: 'Supprimer',
    bilingualReady: 'EN + FR Prêt',
    missingFr: 'FR manquant',
    missingEn: 'EN manquant',
    autoTranslateQuestionEnFr: '✨ Traduire EN → FR',
    autoTranslateQuestionFrEn: '✨ Traduire FR → EN',
    questionPromptEnPlaceholder: 'Question en anglais...',
    questionPromptFrPlaceholder: 'Question en français...',
    optionEnPlaceholder: 'Réponse (anglais)...',
    optionFrPlaceholder: 'Réponse (français)...',
    addQuestion: '+ Ajouter une question',
    saveQuestions: 'Enregistrer les questions',
    stateLabels: {
      DRAFT: '1. Préparation du quiz',
      LOBBY_OPEN: '2. Inscriptions ouvertes',
      LOBBY_FROZEN: '3. Prêt à démarrer',
      QUESTION_PREVIEW: 'Lecture (3s)',
      QUESTION_ACTIVE: 'Réponses en direct',
      QUESTION_REVEAL: 'Résultats',
      PODIUM_FINAL: '4. Podium Final',
    },
    actions: {
      OPEN_LOBBY: 'Ouvrir les inscriptions (Afficher QR)',
      FREEZE_LOBBY: 'Verrouiller la salle et préparer',
      START_QUESTION_FIRST: 'Lancer la Question 1',
      UNLOCK_ANSWERS: 'Déverrouiller les réponses maintenant',
      REVEAL_ANSWER: 'Arrêter le chrono et révéler',
      FINISH_GAME: 'Afficher le Podium Final',
      NEXT_QUESTION: ({ num }) => `Question suivante (#${num})`,
    },

    // Errors
    errors: {
      REGISTRATION_CLOSED:
        'Les inscriptions sont fermées. Seuls les joueurs déjà inscrits peuvent se reconnecter.',
      NICKNAME_TAKEN: 'Ce pseudo est déjà pris. Veuillez en choisir un autre.',
      NICKNAME_INVALID: 'Veuillez entrer un pseudo valide.',
      NICKNAME_TOO_SHORT: 'Le pseudo doit contenir au moins 2 caractères valides.',
      NICKNAME_PROFANE: 'Veuillez choisir un pseudo approprié pour l’événement.',
      SESSION_NOT_FOUND: 'Code introuvable. Vérifiez le code affiché sur le grand écran.',
      INVALID_HOST_KEY: 'Code secret animateur incorrect.',
      HOST_KEY_NOT_CONFIGURED: "ADMIN_ACCESS_KEY n'est pas configuré sur le serveur.",
      TRANSLATION_UNAVAILABLE:
        'Service de traduction indisponible pour le moment. Vous pouvez saisir la traduction manuellement.',
      REACTION_TOO_FAST: 'Appui trop rapide — attendez l’ouverture de la question.',
      QUESTION_EXPIRED: 'Le temps était déjà écoulé.',
      DEFAULT: 'Une erreur est survenue. Veuillez réessayer.',
    },
  },
};

function detectInitialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('fr')) {
    return 'fr';
  }
  return 'en';
}

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(detectInitialLang);

  const setLang = (next) => {
    const valid = next === 'fr' ? 'fr' : 'en';
    setLangState(valid);
    try {
      localStorage.setItem(STORAGE_KEY, valid);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo(() => {
    const dict = MESSAGES[lang] || MESSAGES.en;
    const t = (key, params = null) => {
      const val = dict[key] ?? MESSAGES.en[key];
      if (typeof val === 'function') return val(params || {});
      return val ?? key;
    };
    const tError = (codeOrMsg) => {
      return dict.errors[codeOrMsg] || MESSAGES.en.errors[codeOrMsg] || codeOrMsg || dict.errors.DEFAULT;
    };
    const pickContent = (item) => pickLocalizedText(item, lang);
    return { lang, setLang, dict, t, tError, pickContent };
  }, [lang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}

export function LanguageSwitcher({ extraOptions = null, value = null, onChange = null }) {
  const { lang, setLang } = useLanguage();
  const active = value || lang;
  const handleSelect = onChange || setLang;
  const options = extraOptions || [
    { id: 'en', label: 'EN' },
    { id: 'fr', label: 'FR' },
  ];

  return (
    <div className="lang-pill" role="group" aria-label="Language">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          className={`lang-pill-btn ${active === opt.id ? 'active' : ''}`}
          onClick={() => handleSelect(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
