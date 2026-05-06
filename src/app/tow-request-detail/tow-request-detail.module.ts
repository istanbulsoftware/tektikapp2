import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { TowRequestDetailPageRoutingModule } from './tow-request-detail-routing.module';
import { TowRequestDetailPage } from './tow-request-detail.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, TowRequestDetailPageRoutingModule],
  declarations: [TowRequestDetailPage]
})
export class TowRequestDetailPageModule {}
