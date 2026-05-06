import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { CarrierJobsPageRoutingModule } from './carrier-jobs-routing.module';
import { CarrierJobsPage } from './carrier-jobs.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, CarrierJobsPageRoutingModule],
  declarations: [CarrierJobsPage]
})
export class CarrierJobsPageModule {}
