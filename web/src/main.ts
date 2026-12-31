import { createApp } from 'vue';
import '../../packages/tokens/palettes.css';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './styles/app.css';
import App from './App.vue';
import { state } from './store';

// Idioma pela URL (?lang=en). Qualquer outro valor é pt. O tema já foi resolvido pelo bootstrap inline.
state.lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'pt';
document.documentElement.lang = state.lang === 'en' ? 'en' : 'pt-BR';
state.palette = document.documentElement.dataset.palette === 'ice-gold' ? 'ice-gold' : 'navy-gold';
createApp(App).mount('#app');
