import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { CarrierApplicationSummary } from '../core/models/auth.models';
import { AlertService } from '../core/services/alert.service';
import { AuthService } from '../core/services/auth.service';
import { CarrierApplicationService, CarrierApplyPayload, CarrierApplyType } from '../core/services/carrier-application.service';

type FileField = 'licensePhoto' | 'identityFront' | 'identityBack' | 'criminalRecord';

@Component({
  selector: 'app-carrier-application',
  templateUrl: './carrier-application.page.html',
  styleUrls: ['./carrier-application.page.scss'],
  standalone: false
})
export class CarrierApplicationPage {
  type: CarrierApplyType = 'moto-courier';
  fullName = '';
  identityNumber = '';
  birthDate = '';
  phone = '';
  email = '';
  cityDistrict = '';
  vehiclePlate = '';
  licenseClass = '';
  dailyHours?: number | null = null;
  hasExperience = false;
  notes = '';
  taxiLicenseNumber = '';
  drivingShift: 'day' | 'night' | 'flexible' | '' = '';
  towVehicleType: 'flatbed' | 'hook' | 'multi' | '' = '';
  serviceRadiusKm?: number | null = null;
  roadsideSupportTypes: Array<'car' | 'motorcycle' | 'commercial' | 'heavy'> = [];
  kvkkAccepted = false;
  isSubmitting = false;
  latestCarrierApplication: CarrierApplicationSummary | null = null;

  selectedFiles: Partial<Record<FileField, File>> = {};

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly authService: AuthService,
    private readonly carrierApplicationService: CarrierApplicationService,
    private readonly alertService: AlertService,
    private readonly loadingController: LoadingController
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.type = this.normalizeType(this.route.snapshot.paramMap.get('type'));
    const me = await this.authService.loadMe(true);
    this.fullName = me?.user.fullName ?? '';
    this.email = me?.user.email ?? '';
    this.phone = me?.user.phone ?? '';
    this.latestCarrierApplication = me?.user.latestCarrierApplication ?? null;
  }

  get pageTitle(): string {
    if (this.type === 'moto-courier') return 'Moto Kurye Basvurusu';
    if (this.type === 'car-courier') return 'Arabali Kurye Basvurusu';
    if (this.type === 'taxi') return 'Taksici Basvurusu';
    return 'Cekici Basvurusu';
  }

  get pageDescription(): string {
    if (this.type === 'moto-courier') return 'Motorlu kurye olarak sisteme katilmak için bilgilerinizi ve evraklarinizi iletin.';
    if (this.type === 'car-courier') return 'Arabali kurye olarak sisteme katilmak için bilgilerinizi ve evraklarinizi iletin.';
    if (this.type === 'taxi') return 'Taksici olarak basvuru bilgilerinizi ve evraklarinizi tamamlayin.';
    return 'Cekici operasyon ekibine katilmak için gerekli bilgileri ve evraklari yukleyin.';
  }

  get submitLabel(): string {
    return this.isSubmitting ? 'Basvuru gönderiliyor...' : 'Basvuruyu Gönder';
  }

  get showCourierFields(): boolean {
    return this.type === 'moto-courier' || this.type === 'car-courier';
  }

  get showTaxiFields(): boolean {
    return this.type === 'taxi';
  }

  get showTowFields(): boolean {
    return this.type === 'tow';
  }

  get canSubmit(): boolean {
    return !!(
      this.fullName.trim() &&
      this.identityNumber.trim() &&
      this.birthDate &&
      this.phone.trim() &&
      this.cityDistrict.trim() &&
      this.licenseClass.trim() &&
      this.kvkkAccepted &&
      this.selectedFiles.licensePhoto &&
      this.selectedFiles.identityFront &&
      this.selectedFiles.identityBack &&
      this.selectedFiles.criminalRecord &&
      (!this.showTaxiFields || this.taxiLicenseNumber.trim()) &&
      (!this.showTowFields || (this.towVehicleType && this.roadsideSupportTypes.length))
    );
  }

  onFileSelected(event: Event, field: FileField): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.selectedFiles[field] = file;
    }
    input.value = '';
  }

  removeFile(field: FileField): void {
    delete this.selectedFiles[field];
  }

  toggleRoadsideSupport(type: 'car' | 'motorcycle' | 'commercial' | 'heavy'): void {
    if (this.roadsideSupportTypes.includes(type)) {
      this.roadsideSupportTypes = this.roadsideSupportTypes.filter((item) => item !== type);
      return;
    }
    this.roadsideSupportTypes = [...this.roadsideSupportTypes, type];
  }

  async submit(): Promise<void> {
    if (!this.canSubmit) {
      await this.alertService.warning('Lutfen gerekli tum alanlari ve evraklari tamamlayin.');
      return;
    }

    const loading = await this.loadingController.create({ message: 'Basvuru gönderiliyor...' });
    this.isSubmitting = true;
    await loading.present();

    try {
      const payload: CarrierApplyPayload = {
        type: this.type,
        fullName: this.fullName,
        identityNumber: this.identityNumber,
        birthDate: this.birthDate,
        phone: this.phone,
        email: this.email,
        cityDistrict: this.cityDistrict,
        vehiclePlate: this.vehiclePlate,
        licenseClass: this.licenseClass,
        dailyHours: this.dailyHours,
        hasExperience: this.hasExperience,
        notes: this.notes,
        taxiLicenseNumber: this.taxiLicenseNumber,
        drivingShift: this.drivingShift,
        towVehicleType: this.towVehicleType,
        serviceRadiusKm: this.serviceRadiusKm,
        roadsideSupportTypes: this.roadsideSupportTypes,
        kvkkAccepted: this.kvkkAccepted,
        files: {
          licensePhoto: this.selectedFiles.licensePhoto!,
          identityFront: this.selectedFiles.identityFront!,
          identityBack: this.selectedFiles.identityBack!,
          criminalRecord: this.selectedFiles.criminalRecord!
        }
      };

      await firstValueFrom(this.carrierApplicationService.submitApplication(payload));
      await this.authService.loadMe(true);
      await this.router.navigate(['/carrier-application-status'], {
        queryParams: { type: this.type }
      });
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Taşıyıcı basvurusu gönderilemedi.');
    } finally {
      this.isSubmitting = false;
      await loading.dismiss();
    }
  }

  fileName(field: FileField): string {
    return this.selectedFiles[field]?.name ?? '';
  }

  private normalizeType(value: string | null): CarrierApplyType {
    if (value === 'car-courier' || value === 'taxi' || value === 'tow') {
      return value;
    }
    return 'moto-courier';
  }
}

