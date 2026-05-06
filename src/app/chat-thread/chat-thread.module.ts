import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { ChatThreadPageRoutingModule } from './chat-thread-routing.module';
import { ChatThreadPage } from './chat-thread.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, ChatThreadPageRoutingModule],
  declarations: [ChatThreadPage]
})
export class ChatThreadPageModule {}
