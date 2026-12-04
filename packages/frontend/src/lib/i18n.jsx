import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { pickLocalizedText } from '@aws-gamify/shared';

const STORAGE_KEY = 'livequiz:lang';

const MESSAGES = {
  en: {
    langName: 'English',

    // Landing
    liveQuizBadge: 'Live Quiz',
    landingTitlePre: 'Join the',
    landingTitleHighlight: 'Live Game',
    landingSubtitle: 'Enter the 6-character code from the big screen and choose your nickname.',
    roomCodePlaceholder: 'Room code',
    nicknamePlaceholder: 'Nickname (max 18 characters)',
    joinGame: 'Enter Game',
    joiningRoom: 'Joining...',
    enterRoomCodeError: 'Please enter the room code shown on the screen.',

    // Host
    hostStudioBadge: 'Host Setup',
    hostTitlePre: 'Create a',
    hostTitleHighlight: 'Live Quiz',
    hostSubtitle: 'Name your event and enter your host passcode to continue.',
    eventTitleEnPlaceholder: 'Quiz title (English)',
    eventTitleFrPlaceholder: 'Quiz title (French, optional)',
    hostPasscodeRequired: 'Host passcode',
    hostPasscodeOptional: 'Host passcode (optional in local mode)',
    enterHostPasscodeError: 'Please enter your host passcode.',
    createQuizBtn: 'Create Quiz',
    openingStudio: 'Creating...',

    // Play
    playerController: 'Player',
    roomPrefix: 'Room',
    joinLiveQuizTitle: 'Join Quiz',
    pickNicknamePlaceholder: 'Choose a nickname',
    enterNicknameError: 'Please enter a nickname.',
    waitingHostOpen: 'Waiting for host to open registration...',
    quizAlreadyStarted: 'Quiz already started',
    joinQuizBtn: 'Join Quiz',
    joining: 'Joining...',
    waitingRoom: 'Waiting',
    connected: 'Online',
    reconnecting: 'Reconnecting...',
    youreIn: "You're in",
    watchBigScreen: 'Look at the big screen',
    spotSavedBody: 'Your seat is saved. Your 4 answer buttons will appear as soon as the host starts.',
    startingSoon: 'Starting soon',
    questionOf: ({ current, total }) => `Question ${current} of ${total}`,
    eyesOnScreen: 'Read the question on the screen...',
    waitingQuestion1: 'Waiting for Question 1...',
    buttonsUnlockHint: 'Answer buttons unlock automatically.',
    lockedInBanner: 'Answer locked in — waiting for results',
    correctResult: 'Correct!',
    timesUpResult: "Time's up",
    incorrectResult: 'Incorrect',
    streakBadge: ({ count }) => `Streak x${count}`,
    totalScoreLabel: ({ score }) => `Total score: ${score} pts`,
    rankFirst: '1st place — You are in the lead!',
    rankBehind: ({ rank, pts, name, aboveRank }) =>
      `Rank #${rank} — ${pts} pts behind ${name} (#${aboveRank})`,
    gameOver: 'Final Results',
    placedRank: ({ rank }) => `Final Rank: #${rank}`,
    thanksForPlaying: 'Thanks for playing!',
    finalScore: 'SCORE',
    accuracy: 'CORRECT',
    bestStreak: 'STREAK',
    playersLabel: 'PLAYERS',

    // Stage
    stageUnavailable: 'Screen unavailable',
    settingUp: 'Setup in progress',
    joinNow: 'Join now',
    soundOn: 'Sound: On',
    soundOff: 'Sound: Off',
    roomCodeLabel: 'ROOM CODE',
    loadingQr: 'Loading QR...',
    playerWordSingular: 'player',
    playerWordPlural: 'players',
    readySuffix: 'joined',
    waitingHostLobby: 'Waiting for the host to open registration...',
    scanQrPrompt: 'Scan the QR code or enter the code above on your phone.',
    liveBadge: 'Live',
    connectingBadge: 'Connecting...',
    doorsLocked: 'Registration closed',
    eyesUpTitle: 'Get ready — Question 1 is starting',
    playersConnectedCount: ({ connected, total }) => `${connected} / ${total} connected`,
    finalWinners: 'Winners Podium',
    replayCeremony: 'Replay Podium',
    showFullRankings: 'All Rankings',
    backToPodium: 'Back to Podium',
    championLabel: '1st Place',
    runnerUpLabel: '2nd Place',
    thirdPlaceLabel: '3rd Place',
    honorableMentions: 'Top Runners-Up',
    gradeMaster: 'Grade S — Master',
    gradeExpert: 'Grade A — Expert',
    gradeSolid: 'Grade B — Solid',
    gradeChallenger: 'Grade C — Challenger',
    fullFinalRankingsTitle: 'Complete Final Rankings',
    rightSuffix: 'correct',
    top5Standings: ({ q, total }) => `Top 5 — After Question ${q} of ${total}`,
    showAnswerBreakdown: 'Answer Breakdown',
    noScoresYet: 'No scores yet.',
    readTheScreen: 'Read the question',
    secondsLeft: ({ secs }) => `${secs}s`,
    showTop5: 'Top 5 Leaderboard',
    answeredCount: ({ answered, total }) => `${answered} / ${total} answered`,
    loadingQuestion: 'Loading question...',

    // Admin
    hostAccessRequired: 'Host Access Required',
    hostAccessHint: 'Ask the organizer for the Host Share Link, or paste your token below.',
    pasteHostTokenPlaceholder: 'Paste host token',
    openHostPanel: 'Open Host Panel',
    hostPanel: 'Host Controls',
    liveSync: 'Connected',
    openBigScreen: 'Open Projector Screen',
    copyPlayerLink: 'Copy Player Link',
    inviteCohost: 'Share Host Access',
    copied: 'Copied!',
    stageControl: 'Run the Quiz',
    keyboardHint: 'Tip: Press Space or Right Arrow to move to the next step.',
    updating: 'Updating...',
    endQuizBtn: 'Finish Quiz Early',
    joinedStat: 'Joined',
    onlineNowStat: 'Online',
    answeredStat: 'Answered',
    whatsOnStage: 'Current Screen',
    currentTop5: 'TOP 5 LEADERS',
    lobbyOpenHint: 'Students can now scan the QR code on the projector screen.',
    lobbyFrozenHint: 'Room is closed to new players. Start Question 1 when ready.',
    draftHint: 'Review or edit your questions, then open the room for players.',
    questionsTitle: ({ count }) => `Questions (${count})`,
    autoTranslateMissing: 'Auto-Translate Empty Fields',
    advancedImportToggle: 'Import JSON',
    closeImport: 'Close Import',
    translating: 'Translating...',
    unsavedEdits: 'Unsaved changes',
    savedQuestionsCount: ({ count }) => `Saved ${count} questions`,
    translatedAllNotice: 'Missing translations filled. Click Save Changes to apply.',
    importAndSave: 'Import & Save',
    importHint: 'Paste a JSON array of questions. Missing EN/FR fields can be auto-translated.',
    autoTranslateOnImport: 'Auto-translate missing language',
    importSourceEn: 'Source is English (fill French)',
    importSourceFr: 'Source is French (fill English)',
    questionHeader: ({ num }) => `Question ${num}`,
    timeLabel: 'Timer',
    removeBtn: 'Delete',
    bilingualReady: 'EN + FR Ready',
    missingFr: 'French missing',
    missingEn: 'English missing',
    translateQuestionBtn: 'Auto-Translate',
    questionPromptEnPlaceholder: 'Question (English)',
    questionPromptFrPlaceholder: 'Question (French)',
    optionEnPlaceholder: 'Choice (English)',
    optionFrPlaceholder: 'Choice (French)',
    addQuestion: '+ Add Question',
    saveQuestions: 'Save Changes',
    stateLabels: {
      DRAFT: 'Step 1: Prepare Questions',
      LOBBY_OPEN: 'Step 2: Players Joining',
      LOBBY_FROZEN: 'Step 3: Ready to Start',
      QUESTION_PREVIEW: 'Reading Time',
      QUESTION_ACTIVE: 'Answering Live',
      QUESTION_REVEAL: 'Results',
      PODIUM_FINAL: 'Final Podium',
    },
    actions: {
      OPEN_LOBBY: 'Open Room for Players',
      FREEZE_LOBBY: 'Close Registration & Prepare',
      START_QUESTION_FIRST: 'Start Question 1',
      UNLOCK_ANSWERS: 'Start Timer Now',
      REVEAL_ANSWER: 'Show Results Now',
      FINISH_GAME: 'Show Winners Podium',
      NEXT_QUESTION: ({ num }) => `Next: Question ${num}`,
    },

    // Errors
    errors: {
      REGISTRATION_CLOSED: 'Registration is closed for this session.',
      NICKNAME_TAKEN: 'This nickname is already taken. Please choose another.',
      NICKNAME_INVALID: 'Please enter a valid nickname.',
      NICKNAME_TOO_SHORT: 'Nickname must be at least 2 characters.',
      NICKNAME_PROFANE: 'Please choose an appropriate nickname.',
      SESSION_NOT_FOUND: 'Room code not found. Please check the screen.',
      INVALID_HOST_KEY: 'Incorrect host passcode.',
      HOST_KEY_NOT_CONFIGURED: 'Server is missing ADMIN_ACCESS_KEY.',
      TRANSLATION_UNAVAILABLE: 'Auto-translation is offline right now. Please type the translation manually.',
      REACTION_TOO_FAST: 'Please wait until the buttons unlock.',
      QUESTION_EXPIRED: 'Time ran out before your answer arrived.',
      DEFAULT: 'Something went wrong. Please try again.',
    },
  },

  fr: {
    langName: 'Français',

    // Landing
    liveQuizBadge: 'Quiz en Direct',
    landingTitlePre: 'Rejoindre le',
    landingTitleHighlight: 'Quiz Live',
    landingSubtitle: 'Entrez le code à 6 caractères affiché sur le grand écran et choisissez votre pseudo.',
    roomCodePlaceholder: 'Code de la salle',
    nicknamePlaceholder: 'Pseudo (18 caractères max)',
    joinGame: 'Rejoindre',
    joiningRoom: 'Connexion...',
    enterRoomCodeError: 'Veuillez entrer le code affiché sur le grand écran.',

    // Host
    hostStudioBadge: 'Création Animateur',
    hostTitlePre: 'Créer un',
    hostTitleHighlight: 'Quiz en Direct',
    hostSubtitle: 'Nommez votre événement et entrez le code animateur pour continuer.',
    eventTitleEnPlaceholder: 'Titre du quiz (Anglais)',
    eventTitleFrPlaceholder: 'Titre du quiz (Français, optionnel)',
    hostPasscodeRequired: 'Code animateur',
    hostPasscodeOptional: 'Code animateur (optionnel en local)',
    enterHostPasscodeError: 'Veuillez entrer votre code animateur.',
    createQuizBtn: 'Créer le Quiz',
    openingStudio: 'Création...',

    // Play
    playerController: 'Joueur',
    roomPrefix: 'Salle',
    joinLiveQuizTitle: 'Rejoindre le Quiz',
    pickNicknamePlaceholder: 'Choisissez un pseudo',
    enterNicknameError: 'Veuillez entrer un pseudo.',
    waitingHostOpen: "En attente de l'ouverture par l'animateur...",
    quizAlreadyStarted: 'Le quiz a déjà commencé',
    joinQuizBtn: 'Entrer dans la salle',
    joining: 'Connexion...',
    waitingRoom: 'En attente',
    connected: 'En ligne',
    reconnecting: 'Reconnexion...',
    youreIn: 'Inscrit',
    watchBigScreen: 'Regardez le grand écran',
    spotSavedBody: 'Votre place est réservée. Vos 4 boutons apparaîtront dès le démarrage.',
    startingSoon: 'Début imminent',
    questionOf: ({ current, total }) => `Question ${current} sur ${total}`,
    eyesOnScreen: 'Lisez la question sur le grand écran...',
    waitingQuestion1: 'En attente de la question 1...',
    buttonsUnlockHint: 'Les boutons vont se déverrouiller automatiquement.',
    lockedInBanner: 'Réponse enregistrée — en attente des résultats',
    correctResult: 'Bonne réponse !',
    timesUpResult: 'Temps écoulé',
    incorrectResult: 'Mauvaise réponse',
    streakBadge: ({ count }) => `Série x${count}`,
    totalScoreLabel: ({ score }) => `Score total : ${score} pts`,
    rankFirst: '1re place — Vous êtes en tête !',
    rankBehind: ({ rank, pts, name, aboveRank }) =>
      `Rang #${rank} — ${pts} pts derrière ${name} (#${aboveRank})`,
    gameOver: 'Résultats finaux',
    placedRank: ({ rank }) => `Classement final : #${rank}`,
    thanksForPlaying: 'Merci d’avoir participé !',
    finalScore: 'SCORE',
    accuracy: 'BONNES RÉP.',
    bestStreak: 'SÉRIE MAX',
    playersLabel: 'JOUEURS',

    // Stage
    stageUnavailable: 'Écran indisponible',
    settingUp: 'Préparation en cours',
    joinNow: 'Rejoignez maintenant',
    soundOn: 'Son : Activé',
    soundOff: 'Son : Coupé',
    roomCodeLabel: 'CODE SALLE',
    loadingQr: 'Chargement QR...',
    playerWordSingular: 'joueur',
    playerWordPlural: 'joueurs',
    readySuffix: 'inscrits',
    waitingHostLobby: "En attente de l'ouverture des inscriptions...",
    scanQrPrompt: 'Scannez le QR code ou entrez le code ci-dessus sur votre téléphone.',
    liveBadge: 'En direct',
    connectingBadge: 'Connexion...',
    doorsLocked: 'Inscriptions fermées',
    eyesUpTitle: 'Préparez-vous — La question 1 arrive',
    playersConnectedCount: ({ connected, total }) => `${connected} / ${total} connectés`,
    finalWinners: 'Podium des gagnants',
    replayCeremony: 'Rejouer le podium',
    showFullRankings: 'Tout le classement',
    backToPodium: 'Retour au podium',
    championLabel: '1re Place',
    runnerUpLabel: '2e Place',
    thirdPlaceLabel: '3e Place',
    honorableMentions: 'Mentions honorables',
    gradeMaster: 'Mention S — Maître',
    gradeExpert: 'Mention A — Expert',
    gradeSolid: 'Mention B — Solide',
    gradeChallenger: 'Mention C — Challenger',
    fullFinalRankingsTitle: 'Classement final complet',
    rightSuffix: 'bonnes rép.',
    top5Standings: ({ q, total }) => `Top 5 — Après Question ${q} sur ${total}`,
    showAnswerBreakdown: 'Voir les réponses',
    noScoresYet: 'Aucun score pour le moment.',
    readTheScreen: 'Lisez la question',
    secondsLeft: ({ secs }) => `${secs}s`,
    showTop5: 'Classement Top 5',
    answeredCount: ({ answered, total }) => `${answered} / ${total} réponses`,
    loadingQuestion: 'Chargement...',

    // Admin
    hostAccessRequired: 'Accès Animateur Requis',
    hostAccessHint: "Demandez le lien de partage à l'organisateur ou collez votre jeton ci-dessous.",
    pasteHostTokenPlaceholder: 'Coller le jeton animateur',
    openHostPanel: 'Ouvrir le panneau',
    hostPanel: 'Contrôle Animateur',
    liveSync: 'Connecté',
    openBigScreen: 'Ouvrir Grand Écran',
    copyPlayerLink: 'Copier lien Joueur',
    inviteCohost: 'Partager accès Animateur',
    copied: 'Copié !',
    stageControl: 'Piloter le Quiz',
    keyboardHint: 'Astuce : Appuyez sur Espace ou Flèche Droite pour avancer.',
    updating: 'Mise à jour...',
    endQuizBtn: 'Terminer maintenant',
    joinedStat: 'Inscrits',
    onlineNowStat: 'En ligne',
    answeredStat: 'Réponses',
    whatsOnStage: "À l'écran",
    currentTop5: 'TOP 5 ACTUEL',
    lobbyOpenHint: 'Les participants peuvent scanner le QR code sur le grand écran.',
    lobbyFrozenHint: 'Salle fermée. Lancez la question 1 quand tout le monde est prêt.',
    draftHint: 'Préparez vos questions, puis ouvrez la salle aux participants.',
    questionsTitle: ({ count }) => `Questions (${count})`,
    autoTranslateMissing: 'Traduire les champs vides',
    advancedImportToggle: 'Importer JSON',
    closeImport: 'Fermer Import',
    translating: 'Traduction...',
    unsavedEdits: 'Modifications non enregistrées',
    savedQuestionsCount: ({ count }) => `${count} questions enregistrées`,
    translatedAllNotice: 'Traductions générées. Cliquez sur Enregistrer.',
    importAndSave: 'Importer et Enregistrer',
    importHint: 'Collez un tableau JSON. Les champs EN/FR manquants peuvent être traduits.',
    autoTranslateOnImport: 'Traduire automatiquement la langue manquante',
    importSourceEn: 'Source en anglais (remplir le français)',
    importSourceFr: "Source en français (remplir l'anglais)",
    questionHeader: ({ num }) => `Question ${num}`,
    timeLabel: 'Durée',
    removeBtn: 'Supprimer',
    bilingualReady: 'EN + FR Prêt',
    missingFr: 'Français manquant',
    missingEn: 'Anglais manquant',
    translateQuestionBtn: 'Auto-Traduire',
    questionPromptEnPlaceholder: 'Question (Anglais)',
    questionPromptFrPlaceholder: 'Question (Français)',
    optionEnPlaceholder: 'Choix (Anglais)',
    optionFrPlaceholder: 'Choix (Français)',
    addQuestion: '+ Ajouter une question',
    saveQuestions: 'Enregistrer',
    stateLabels: {
      DRAFT: 'Étape 1 : Préparation',
      LOBBY_OPEN: 'Étape 2 : Inscriptions ouvertes',
      LOBBY_FROZEN: 'Étape 3 : Prêt à démarrer',
      QUESTION_PREVIEW: 'Temps de lecture',
      QUESTION_ACTIVE: 'Réponses en direct',
      QUESTION_REVEAL: 'Résultats',
      PODIUM_FINAL: 'Podium Final',
    },
    actions: {
      OPEN_LOBBY: 'Ouvrir la salle aux joueurs',
      FREEZE_LOBBY: 'Fermer les inscriptions et préparer',
      START_QUESTION_FIRST: 'Lancer la Question 1',
      UNLOCK_ANSWERS: 'Lancer le chrono maintenant',
      REVEAL_ANSWER: 'Afficher les résultats',
      FINISH_GAME: 'Afficher le Podium Final',
      NEXT_QUESTION: ({ num }) => `Suivant : Question ${num}`,
    },

    // Errors
    errors: {
      REGISTRATION_CLOSED: 'Les inscriptions sont fermées pour cette session.',
      NICKNAME_TAKEN: 'Ce pseudo est déjà pris. Veuillez en choisir un autre.',
      NICKNAME_INVALID: 'Veuillez entrer un pseudo valide.',
      NICKNAME_TOO_SHORT: 'Le pseudo doit contenir au moins 2 caractères.',
      NICKNAME_PROFANE: 'Veuillez choisir un pseudo approprié.',
      SESSION_NOT_FOUND: 'Code introuvable. Vérifiez le code affiché.',
      INVALID_HOST_KEY: 'Code animateur incorrect.',
      HOST_KEY_NOT_CONFIGURED: "ADMIN_ACCESS_KEY n'est pas configuré sur le serveur.",
      TRANSLATION_UNAVAILABLE: 'Traduction automatique indisponible. Saisissez la traduction manuellement.',
      REACTION_TOO_FAST: 'Attendez le déverrouillage des boutons.',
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
