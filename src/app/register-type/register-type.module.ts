import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';

import { RegisterTypePageRoutingModule } from './register-type-routing.module';
import { RegisterTypePage } from './register-type.page';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    RegisterTypePageRoutingModule
  ],
  declarations: [RegisterTypePage]
})
export class RegisterTypePageModule {}
