import { Directive } from '@angular/core';

@Directive({ selector: '[appFilterToolbar]', host: { class: 'filter-toolbar' } })
export class FilterToolbar {}

@Directive({ selector: '[appSurfaceCard]', host: { class: 'surface-card' } })
export class SurfaceCard {}
