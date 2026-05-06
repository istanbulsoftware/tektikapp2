import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ChatCenterPage } from './chat-center.page';

const routes: Routes = [
  {
    path: '',
    component: ChatCenterPage
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class ChatCenterPageRoutingModule {}
