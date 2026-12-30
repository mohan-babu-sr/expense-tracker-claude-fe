import { Component, computed, inject, output } from '@angular/core';
import { SlimBarService } from '../../services/slim-bar.service';

/** The name and month of the page once its title is scrolled away (v24.1, R120 AC15, design §79.6). A tap goes to the top. */
@Component({
  selector: 'app-slim-bar',
  standalone: false,
  templateUrl: './slim-bar.html',
  styleUrl: './slim-bar.scss',
})
export class SlimBar {
  private readonly service = inject(SlimBarService);
  readonly top = output<HTMLElement>();
  protected readonly page = computed(() => (this.service.page()?.gone() ? this.service.page() : null));
  protected readonly detail = computed(() => this.page()?.detail() || this.service.month());
}
