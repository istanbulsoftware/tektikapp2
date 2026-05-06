import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { TowCallPageRoutingModule } from './tow-call-routing.module';
import { TowCallPage } from './tow-call.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, TowCallPageRoutingModule],
  declarations: [TowCallPage]
})
export class TowCallPageModule {}

