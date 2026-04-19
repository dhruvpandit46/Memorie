// app.js
// ============================================
// CONFIGURATION
// ============================================
const CONFIG = {
  ANTHROPIC_API_KEY: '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', // Replace with your actual API key
  ANTHROPIC_API_URL: 'https://api.anthropic.com/v1/messages',
  MODEL: 'claude-sonnet-4-20250514',
  MAX_TOKENS: 1000
};

// ============================================
// STATE MANAGEMENT
// ============================================
const AppState = {
  // Recording
  isRecording: false,
  mediaRecorder: null,
  audioContext: null,
  analyser: null,
  animationFrame: null,
  recognition: null,
  currentLanguage: 'en-US',
  
  // Refinement
  currentTone: 'reflective',
  rawTranscript: '',
  refinedEntry: null,
  
  // TTS
  synthesis: window.speechSynthesis,
  utterance: null,
  voices: [],
  isPlaying: false,
  currentVoice: null,
  highlightTimer: null,
  
  // Library TTS
  libraryIsPlaying: false,
  libraryUtterance: null,
  libraryCurrentVoice: null,
  libraryHighlightTimer: null,
  
  // UI
  activeTab: 'capture'
};

// ============================================
// UTILITY FUNCTIONS
// ============================================
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(20px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

function updateWordCount() {
  const textarea = document.getElementById('transcript-textarea');
  const text = textarea.value.trim();
  const words = text ? text.split(/\s+/).length : 0;
  document.getElementById('word-count').textContent = `${words} word${words !== 1 ? 's' : ''}`;
}

function formatDate() {
  const date = new Date();
  return date.toLocaleDateString('en-US', { 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  });
}

// ============================================
// VOICE RECORDING
// ============================================
function initSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast('Speech recognition not supported in this browser', 'error');
    return null;
  }
  
  const recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = AppState.currentLanguage;
  
  recognition.onresult = (event) => {
    let interimTranscript = '';
    let finalTranscript = '';
    
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += transcript + ' ';
      } else {
        interimTranscript += transcript;
      }
    }
    
    const textarea = document.getElementById('transcript-textarea');
    const currentText = textarea.value;
    
    if (finalTranscript) {
      textarea.value = currentText + finalTranscript;
    }
    
    updateWordCount();
  };
  
  recognition.onerror = (event) => {
    console.error('Recognition error:', event.error);
    if (event.error === 'not-allowed') {
      showToast('Microphone access denied', 'error');
    }
  };
  
  recognition.onend = () => {
    if (AppState.isRecording) {
      recognition.start();
    }
  };
  
  return recognition;
}

async function initAudioVisualizer() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    AppState.audioContext = new (window.AudioContext || window.webkitAudioContext)();
    AppState.analyser = AppState.audioContext.createAnalyser();
    AppState.analyser.fftSize = 256;
    
    const source = AppState.audioContext.createMediaStreamSource(stream);
    source.connect(AppState.analyser);
    
    return true;
  } catch (error) {
    console.error('Audio context error:', error);
    showToast('Could not access microphone', 'error');
    return false;
  }
}

function drawWaveform() {
  if (!AppState.analyser) return;
  
  const canvas = document.getElementById('waveform-canvas');
  const ctx = canvas.getContext('2d');
  const bufferLength = AppState.analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  
  const draw = () => {
    if (!AppState.isRecording) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    
    AppState.animationFrame = requestAnimationFrame(draw);
    AppState.analyser.getByteFrequencyData(dataArray);
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    const barWidth = (canvas.width / bufferLength) * 2.5;
    let barHeight;
    let x = 0;
    
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, '#F5A623');
    gradient.addColorStop(1, '#F5A62380');
    
    for (let i = 0; i < bufferLength; i++) {
      barHeight = (dataArray[i] / 255) * canvas.height * 0.8;
      
      ctx.fillStyle = gradient;
      ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
      
      x += barWidth + 1;
    }
  };
  
  draw();
}

async function startRecording() {
  const micButton = document.getElementById('mic-button');
  const canvas = document.getElementById('waveform-canvas');
  
  // Initialize recognition if not already
  if (!AppState.recognition) {
    AppState.recognition = initSpeechRecognition();
    if (!AppState.recognition) return;
  }
  
  // Initialize audio visualizer
  const audioReady = await initAudioVisualizer();
  if (!audioReady) return;
  
  // Start recording
  AppState.isRecording = true;
  micButton.classList.add('recording');
  canvas.classList.add('active');
  
  try {
    AppState.recognition.start();
    drawWaveform();
  } catch (error) {
    console.error('Start recording error:', error);
    showToast('Could not start recording', 'error');
  }
}

function stopRecording() {
  const micButton = document.getElementById('mic-button');
  const canvas = document.getElementById('waveform-canvas');
  
  AppState.isRecording = false;
  micButton.classList.remove('recording');
  canvas.classList.remove('active');
  
  if (AppState.recognition) {
    AppState.recognition.stop();
  }
  
  if (AppState.animationFrame) {
    cancelAnimationFrame(AppState.animationFrame);
  }
  
  if (AppState.audioContext) {
    AppState.audioContext.close();
    AppState.audioContext = null;
    AppState.analyser = null;
  }
}

// ============================================
// AI REFINEMENT
// ============================================
function getSystemPrompt(tone) {
  const basePrompt = `You are a thoughtful journal editor. The user has spoken their raw, unfiltered thoughts. Transform this into a beautifully written first-person journal entry. Preserve the user's original meaning and feelings.`;
  
  const tonePrompts = {
    reflective: `Use a reflective tone - introspective, contemplative, and wise. Focus on deeper meanings and personal growth.`,
    storytelling: `Use a storytelling tone - narrative, descriptive, and engaging. Bring the moments to life with vivid details.`,
    casual: `Use a casual tone - relaxed, conversational, and friendly. Write as if talking to a close friend.`,
    formal: `Use a formal tone - polished, structured, and professional. Maintain elegance and precision.`
  };
  
  return `${basePrompt} ${tonePrompts[tone]} Return ONLY valid JSON in this format (no markdown, no backticks): { "title": "short title max 5 words", "tags": ["tag1","tag2","tag3"], "entry": "full polished entry" }`;
}

async function refineWithAI() {
  const textarea = document.getElementById('transcript-textarea');
  const rawText = textarea.value.trim();
  
  if (!rawText) {
    showToast('Please enter or record some text first', 'error');
    return;
  }
  
  if (!CONFIG.ANTHROPIC_API_KEY || CONFIG.ANTHROPIC_API_KEY === 'YOUR_ANTHROPIC_API_KEY_HERE') {
    showToast('Please set your Anthropic API key in app.js', 'error');
    return;
  }
  
  // Show loading
  document.getElementById('refine-loading').classList.remove('hidden');
  document.getElementById('refined-entry-card').classList.add('hidden');
  document.getElementById('refine-button').disabled = true;
  
  try {
    const response = await fetch(CONFIG.ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CONFIG.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: CONFIG.MODEL,
        max_tokens: CONFIG.MAX_TOKENS,
        system: getSystemPrompt(AppState.currentTone),
        messages: [{ role: 'user', content: rawText }]
      })
    });
    
    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    
    const data = await response.json();
    let content = data.content[0].text;
    
    // Clean response - remove any markdown code fences
    content = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    
    // Parse JSON
    const refined = JSON.parse(content);
    AppState.refinedEntry = refined;
    
    // Display refined entry
    displayRefinedEntry(refined);
    
  } catch (error) {
    console.error('AI refinement error:', error);
    showToast('Failed to refine with AI. Please try again.', 'error');
  } finally {
    document.getElementById('refine-loading').classList.add('hidden');
    document.getElementById('refine-button').disabled = false;
  }
}

function displayRefinedEntry(refined) {
  const card = document.getElementById('refined-entry-card');
  const titleEl = document.getElementById('entry-title');
  const tagsEl = document.getElementById('entry-tags');
  const contentEl = document.getElementById('entry-content');
  
  titleEl.textContent = refined.title;
  
  // Create tags
  tagsEl.innerHTML = '';
  refined.tags.forEach(tag => {
    const tagSpan = document.createElement('span');
    tagSpan.className = 'tag';
    tagSpan.textContent = tag;
    tagsEl.appendChild(tagSpan);
  });
  
  contentEl.textContent = refined.entry;
  
  card.classList.remove('hidden');
  
  // Setup TTS voices with new content
  populateVoiceList();
  populateLibraryVoiceList();
}

// ============================================
// TEXT TO SPEECH
// ============================================
function populateVoiceList() {
  const voices = AppState.synthesis.getVoices();
  if (voices.length === 0) return;
  
  AppState.voices = voices;
  const select = document.getElementById('voice-select');
  select.innerHTML = '';
  
  // Group voices by language and gender
  const englishMale = voices.filter(v => v.lang.includes('en') && v.name.toLowerCase().includes('male'));
  const englishFemale = voices.filter(v => v.lang.includes('en') && v.name.toLowerCase().includes('female'));
  const hindiMale = voices.filter(v => v.lang.includes('hi') && v.name.toLowerCase().includes('male'));
  const hindiFemale = voices.filter(v => v.lang.includes('hi') && v.name.toLowerCase().includes('female'));
  
  addVoiceOption(select, 'English (Male)', englishMale[0] || voices.find(v => v.lang.includes('en')));
  addVoiceOption(select, 'English (Female)', englishFemale[0] || voices.find(v => v.lang.includes('en')));
  addVoiceOption(select, 'Hindi (Male)', hindiMale[0] || voices.find(v => v.lang.includes('hi')));
  addVoiceOption(select, 'Hindi (Female)', hindiFemale[0] || voices.find(v => v.lang.includes('hi')));
}

function addVoiceOption(select, label, voice) {
  if (voice) {
    const option = document.createElement('option');
    option.value = voice.name;
    option.textContent = label;
    select.appendChild(option);
  }
}

function populateLibraryVoiceList() {
  const voices = AppState.synthesis.getVoices();
  if (voices.length === 0) return;
  
  const select = document.getElementById('library-voice-select');
  select.innerHTML = '';
  
  const englishMale = voices.filter(v => v.lang.includes('en') && v.name.toLowerCase().includes('male'));
  const englishFemale = voices.filter(v => v.lang.includes('en') && v.name.toLowerCase().includes('female'));
  const hindiMale = voices.filter(v => v.lang.includes('hi') && v.name.toLowerCase().includes('male'));
  const hindiFemale = voices.filter(v => v.lang.includes('hi') && v.name.toLowerCase().includes('female'));
  
  addVoiceOption(select, 'English (Male)', englishMale[0] || voices.find(v => v.lang.includes('en')));
  addVoiceOption(select, 'English (Female)', englishFemale[0] || voices.find(v => v.lang.includes('en')));
  addVoiceOption(select, 'Hindi (Male)', hindiMale[0] || voices.find(v => v.lang.includes('hi')));
  addVoiceOption(select, 'Hindi (Female)', hindiFemale[0] || voices.find(v => v.lang.includes('hi')));
}

function getSelectedVoice(selectId) {
  const select = document.getElementById(selectId);
  const selectedName = select.value;
  return AppState.voices.find(v => v.name === selectedName);
}

function speakText(text, voice, isLibrary = false) {
  if (!text) {
    showToast('No text to speak', 'error');
    return;
  }
  
  // Stop any ongoing speech
  AppState.synthesis.cancel();
  
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.rate = 0.9;
  utterance.pitch = 1;
  
  // Set language based on voice
  if (voice) {
    utterance.lang = voice.lang;
  }
  
  utterance.onstart = () => {
    if (isLibrary) {
      AppState.libraryIsPlaying = true;
      updateLibraryPlayButton(true);
    } else {
      AppState.isPlaying = true;
      updatePlayButton(true);
    }
  };
  
  utterance.onend = () => {
    if (isLibrary) {
      AppState.libraryIsPlaying = false;
      updateLibraryPlayButton(false);
      document.getElementById('library-playback-progress').style.width = '0%';
    } else {
      AppState.isPlaying = false;
      updatePlayButton(false);
      document.getElementById('playback-progress').style.width = '0%';
    }
    clearHighlight();
  };
  
  utterance.onerror = () => {
    if (isLibrary) {
      AppState.libraryIsPlaying = false;
      updateLibraryPlayButton(false);
    } else {
      AppState.isPlaying = false;
      updatePlayButton(false);
    }
  };
  
  utterance.onboundary = (event) => {
    if (event.name === 'word') {
      const charIndex = event.charIndex;
      const charLength = event.charLength;
      
      if (!isLibrary) {
        highlightWord(charIndex, charLength, text);
      }
      
      // Update progress
      const progress = ((charIndex + charLength) / text.length) * 100;
      const progressBar = isLibrary ? 
        document.getElementById('library-playback-progress') : 
        document.getElementById('playback-progress');
      progressBar.style.width = `${progress}%`;
    }
  };
  
  if (isLibrary) {
    AppState.libraryUtterance = utterance;
  } else {
    AppState.utterance = utterance;
  }
  
  AppState.synthesis.speak(utterance);
}

function highlightWord(charIndex, charLength, text) {
  const container = document.getElementById('highlighted-text');
  const before = text.substring(0, charIndex);
  const word = text.substring(charIndex, charIndex + charLength);
  const after = text.substring(charIndex + charLength);
  
  container.innerHTML = `${before}<mark>${word}</mark>${after}`;
}

function clearHighlight() {
  const container = document.getElementById('highlighted-text');
  const entry = AppState.refinedEntry;
  if (entry) {
    container.textContent = entry.entry;
  }
}

function updatePlayButton(isPlaying) {
  const btn = document.getElementById('play-pause-btn');
  if (isPlaying) {
    btn.classList.add('playing');
    btn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
        <rect x="5" y="4" width="3" height="12" rx="1" fill="currentColor"/>
        <rect x="12" y="4" width="3" height="12" rx="1" fill="currentColor"/>
      </svg>
    `;
  } else {
    btn.classList.remove('playing');
    btn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
        <path d="M5 3L17 10L5 17V3Z" fill="currentColor"/>
      </svg>
    `;
  }
}

function updateLibraryPlayButton(isPlaying) {
  const btn = document.getElementById('library-play-pause-btn');
  if (isPlaying) {
    btn.classList.add('playing');
    btn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
        <rect x="5" y="4" width="3" height="12" rx="1" fill="currentColor"/>
        <rect x="12" y="4" width="3" height="12" rx="1" fill="currentColor"/>
      </svg>
    `;
  } else {
    btn.classList.remove('playing');
    btn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
        <path d="M5 3L17 10L5 17V3Z" fill="currentColor"/>
      </svg>
    `;
  }
}

// ============================================
// EXPORT FUNCTIONS
// ============================================
function downloadPDF() {
  if (!AppState.refinedEntry) {
    showToast('No refined entry to export', 'error');
    return;
  }
  
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const entry = AppState.refinedEntry;
  const date = formatDate();
  
  let yPos = 20;
  
  // Date
  doc.setFontSize(10);
  doc.setTextColor(138, 138, 138);
  doc.text(date, 190, yPos, { align: 'right' });
  
  // Title
  yPos += 15;
  doc.setFontSize(22);
  doc.setTextColor(240, 237, 230);
  doc.setFont('Playfair Display', 'bold');
  doc.text(entry.title, 105, yPos, { align: 'center' });
  
  // Tags
  yPos += 12;
  doc.setFontSize(10);
  doc.setTextColor(245, 166, 35);
  doc.text(entry.tags.join(' • '), 105, yPos, { align: 'center' });
  
  // Entry text
  yPos += 20;
  doc.setFontSize(12);
  doc.setTextColor(240, 237, 230);
  doc.setFont('Lora', 'normal');
  
  const lines = doc.splitTextToSize(entry.entry, 170);
  doc.text(lines, 20, yPos);
  
  // Footer
  doc.setFontSize(9);
  doc.setTextColor(138, 138, 138);
  doc.text('Created with Memoire', 105, 280, { align: 'center' });
  
  doc.save(`memoire-${date.replace(/\s+/g, '-').toLowerCase()}.pdf`);
  showToast('PDF downloaded successfully');
}

async function copyToClipboard() {
  if (!AppState.refinedEntry) {
    showToast('No refined entry to copy', 'error');
    return;
  }
  
  const text = `${AppState.refinedEntry.title}\n\n${AppState.refinedEntry.tags.join(' • ')}\n\n${AppState.refinedEntry.entry}`;
  
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied to clipboard');
  } catch (error) {
    showToast('Failed to copy', 'error');
  }
}

function downloadTXT() {
  const textarea = document.getElementById('transcript-textarea');
  const text = textarea.value.trim();
  
  if (!text) {
    showToast('No transcript to download', 'error');
    return;
  }
  
  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `transcript-${Date.now()}.txt`;
  a.click();
  URL.revokeObjectURL(url);
  
  showToast('Transcript downloaded');
}

// ============================================
// LIBRARY FUNCTIONS
// ============================================
async function handleFileUpload(file) {
  if (!file) return;
  
  const extension = file.name.split('.').pop().toLowerCase();
  
  try {
    let text = '';
    
    if (extension === 'txt') {
      text = await readTextFile(file);
    } else if (extension === 'pdf') {
      text = await readPDFFile(file);
    } else {
      showToast('Unsupported file type', 'error');
      return;
    }
    
    // Display extracted text
    const card = document.getElementById('extracted-text-card');
    const textEl = document.getElementById('extracted-text');
    const ttsSection = document.getElementById('library-tts-section');
    
    textEl.textContent = text;
    card.classList.remove('hidden');
    ttsSection.classList.remove('hidden');
    
    // Store text for TTS
    AppState.libraryText = text;
    
  } catch (error) {
    console.error('File upload error:', error);
    showToast('Failed to read file', 'error');
  }
}

function readTextFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

async function readPDFFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  
  let fullText = '';
  
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map(item => item.str).join(' ');
    fullText += pageText + '\n\n';
  }
  
  return fullText.trim();
}

// ============================================
// EVENT LISTENERS
// ============================================
function initializeEventListeners() {
  // Mic button
  const micButton = document.getElementById('mic-button');
  
  micButton.addEventListener('mousedown', startRecording);
  micButton.addEventListener('mouseup', stopRecording);
  micButton.addEventListener('mouseleave', stopRecording);
  
  // Touch events for mobile
  micButton.addEventListener('touchstart', (e) => {
    e.preventDefault();
    startRecording();
  });
  micButton.addEventListener('touchend', (e) => {
    e.preventDefault();
    stopRecording();
  });
  
  // Language toggle
  document.querySelectorAll('.lang-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.lang-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      AppState.currentLanguage = btn.dataset.lang;
      
      if (AppState.recognition) {
        AppState.recognition.lang = AppState.currentLanguage;
      }
    });
  });
  
  // Tone pills
  document.querySelectorAll('.tone-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.tone-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      AppState.currentTone = pill.dataset.tone;
    });
  });
  
  // Clear transcript
  document.getElementById('clear-transcript').addEventListener('click', () => {
    document.getElementById('transcript-textarea').value = '';
    updateWordCount();
  });
  
  // Transcript input
  document.getElementById('transcript-textarea').addEventListener('input', updateWordCount);
  
  // Refine button
  document.getElementById('refine-button').addEventListener('click', refineWithAI);
  
  // Regenerate button
  document.getElementById('regenerate-button').addEventListener('click', refineWithAI);
  
  // Voice select
  document.getElementById('voice-select').addEventListener('change', (e) => {
    AppState.currentVoice = getSelectedVoice('voice-select');
  });
  
  // Play/Pause button
  document.getElementById('play-pause-btn').addEventListener('click', () => {
    if (AppState.isPlaying) {
      AppState.synthesis.pause();
      AppState.isPlaying = false;
      updatePlayButton(false);
    } else if (AppState.synthesis.paused) {
      AppState.synthesis.resume();
      AppState.isPlaying = true;
      updatePlayButton(true);
    } else {
      const entry = AppState.refinedEntry;
      if (!entry) {
        showToast('No entry to speak', 'error');
        return;
      }
      
      const voice = getSelectedVoice('voice-select') || AppState.voices[0];
      const container = document.getElementById('highlighted-text');
      container.textContent = entry.entry;
      
      speakText(entry.entry, voice, false);
    }
  });
  
  // Stop button
  document.getElementById('stop-btn').addEventListener('click', () => {
    AppState.synthesis.cancel();
    AppState.isPlaying = false;
    updatePlayButton(false);
    document.getElementById('playback-progress').style.width = '0%';
    clearHighlight();
  });
  
  // Library Play/Pause
  document.getElementById('library-play-pause-btn').addEventListener('click', () => {
    if (AppState.libraryIsPlaying) {
      AppState.synthesis.pause();
      AppState.libraryIsPlaying = false;
      updateLibraryPlayButton(false);
    } else if (AppState.synthesis.paused) {
      AppState.synthesis.resume();
      AppState.libraryIsPlaying = true;
      updateLibraryPlayButton(true);
    } else {
      const text = AppState.libraryText;
      if (!text) {
        showToast('No text to speak', 'error');
        return;
      }
      
      const voice = getSelectedVoice('library-voice-select') || AppState.voices[0];
      speakText(text, voice, true);
    }
  });
  
  // Library Stop
  document.getElementById('library-stop-btn').addEventListener('click', () => {
    AppState.synthesis.cancel();
    AppState.libraryIsPlaying = false;
    updateLibraryPlayButton(false);
    document.getElementById('library-playback-progress').style.width = '0%';
  });
  
  // Export buttons
  document.getElementById('download-pdf-btn').addEventListener('click', downloadPDF);
  document.getElementById('copy-text-btn').addEventListener('click', copyToClipboard);
  document.getElementById('download-txt-btn').addEventListener('click', downloadTXT);
  
  // Tab navigation
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const tabName = tab.dataset.tab;
      
      document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      
      tab.classList.add('active');
      document.getElementById(`${tabName}-tab`).classList.add('active');
      
      AppState.activeTab = tabName;
    });
  });
  
  // File upload
  const uploadArea = document.getElementById('upload-area');
  const fileInput = document.getElementById('file-input');
  
  uploadArea.addEventListener('click', () => fileInput.click());
  
  uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
  });
  
  uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('dragover');
  });
  
  uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    handleFileUpload(file);
  });
  
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    handleFileUpload(file);
  });
  
  // Voice loading
  AppState.synthesis.onvoiceschanged = () => {
    populateVoiceList();
    populateLibraryVoiceList();
  };
  
  // Initialize voices
  populateVoiceList();
  populateLibraryVoiceList();
}

// ============================================
// INITIALIZATION
// ============================================
document.addEventListener('DOMContentLoaded', () => {
  initializeEventListeners();
  updateWordCount();
  
  // Check browser support
  if (!window.SpeechRecognition && !window.webkitSpeechRecognition) {
    showToast('Speech recognition not supported in this browser', 'error');
  }
  
  if (!window.speechSynthesis) {
    showToast('Text-to-speech not supported in this browser', 'error');
  }
  
  // Set PDF.js worker
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
});