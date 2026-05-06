import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { TowRequestsPageRoutingModule } from './tow-requests-routing.module';
import { TowRequestsPage } from './tow-requests.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, TowRequestsPageRoutingModule],
  declarations: [TowRequestsPage]
})
export class TowRequestsPageModule {}

