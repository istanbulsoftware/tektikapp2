import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { ChatCenterPageRoutingModule } from './chat-center-routing.module';
import { ChatCenterPage } from './chat-center.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, ChatCenterPageRoutingModule],
  declarations: [ChatCenterPage]
})
export class ChatCenterPageModule {}
