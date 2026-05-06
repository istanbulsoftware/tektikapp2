import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { PoolJobDetailPageRoutingModule } from './pool-job-detail-routing.module';
import { PoolJobDetailPage } from './pool-job-detail.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, PoolJobDetailPageRoutingModule],
  declarations: [PoolJobDetailPage]
})
export class PoolJobDetailPageModule {}
