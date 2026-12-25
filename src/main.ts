import { platformBrowser } from '@angular/platform-browser';
import { isDevMode } from '@angular/core';
import { AppModule } from './app/app-module';
import { inject } from '@vercel/analytics';

// Initialize Vercel Web Analytics. It gets only the page, not what follows "?" or "#" (month, category, an expense's id):
// the privacy policy says so (v19.4, R102 AC5).
inject({
  mode: isDevMode() ? 'development' : 'production',
  beforeSend: (event) => ({ ...event, url: event.url.split(/[?#]/)[0] }),
});

platformBrowser().bootstrapModule(AppModule, {
  
})
  .catch(err => console.error(err));
