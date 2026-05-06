import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';

import { AccountPageRoutingModule } from './account-routing.module';
import { AccountPage } from './account.page';
import { AccountAddressesPage } from './account-addresses.page';
import { AccountProfileEditPage } from './account-profile-edit.page';
import { AccountSettingsPage } from './account-settings.page';
import { AccountReviewsPage } from './account-reviews.page';
import { AccountCompletedJobsPage } from './account-completed-jobs.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, AccountPageRoutingModule],
  declarations: [AccountPage, AccountAddressesPage, AccountProfileEditPage, AccountSettingsPage, AccountReviewsPage, AccountCompletedJobsPage]
})
export class AccountPageModule {}
