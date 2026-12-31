# PARS AI Studio

Video senaryoları, sahne görselleri, seslendirme ve sosyal medya yayın planları için yerel çalışma paneli.

## Yerel kurulum

Node.js 22.18+ (22.x) veya 24+ ve npm kullanın. Temiz kurulum için `npm ci` çalıştırın.


1. `.env.example` dosyasını `.env.local` olarak kopyalayın. Kullanacağınız sağlayıcıların anahtarlarını ekleyin. Örnek projeler, panel ve SRT indirme anahtarsız açılır.
2. Geliştirme için `npm run dev` çalıştırın ve http://127.0.0.1:3000 adresini açın.
3. İlk açılışta yönetici şifresini oluşturun. Önceden tanımlamak için `PARS_ADMIN_PASSCODE` kullanabilirsiniz.
4. Üretim derlemesi için `npm run build`, sunucuyu açmak için `npm start` çalıştırın. Tip kontrolü `npm run lint` ile yapılır.

SQLite verileri varsayılan olarak `data/` altında tutulur. Geçici bir test veritabanı için `PARS_DATA_DIR` ayarlayın. Sunucu varsayılan olarak yalnızca kendi bilgisayarınızdan erişilebilir.

Yerel senaryo üretimi için Ollama'yı çalıştırın. Varsayılan model `qwen3.5:4b`. Başka bir kurulu modeli `OLLAMA_MODEL` ile seçebilir veya API Merkezi'nde Ollama'yı birincil senaryo sağlayıcısı yapabilirsiniz. Yerel senaryo üretimi web kaynaklarını doğrulamaz.

Ornith için **Harici API Merkezi** içinden **Ornith 9B (Yerel)** sağlayıcısını senaryo motoru olarak seçin. Stüdyo kurulu `ornith-1.5:9b` modelini tercih eder. Bu model yoksa `ollama pull ornith:9b` ile resmi Ollama modelini kurabilirsiniz. İsterseniz kesin etiketi `ORNITH_MODEL` ile seçin.

Ücretsiz sinir ağı tabanlı ses için **Türkçe Seslendirme & SRT** ekranında **EMA Türkçe (çevrimdışı)** seçilebilir. Windows kurulumu PowerShell'de:

```powershell
$ema = Join-Path $env:LOCALAPPDATA 'PARS AI Studio/ema'
uv venv --python 3.12 $ema
uv pip install --python (Join-Path $ema 'Scripts/python.exe') 'ema-lightning==1.1.0'
```

Farklı bir kurulumda `PARS_EMA_PYTHON` değişkenine Python çalıştırılabilir dosyasının tam yolunu verin. İlk seslendirme model dosyalarını indirir, sonraki üretimler yerelde çalışır.

İlk girişten sonra **Otomasyon Ayarları → API Anahtarlarına Git** üzerinden sağlayıcıların anahtar sayfalarını açabilir ve anahtarları ekleyebilirsiniz. Panelde kaydedilen anahtarlar şifreli olarak tutulur ve sonraki istekte kullanılır. Panelden silindiğinde stüdyo varsa ortam değişkenindeki anahtarı kullanır.

Sahne planına kendi JPG, PNG veya WebP görsellerinizi yükleyebilirsiniz. Stüdyo, tarayıcı desteğine göre sesli MP4 veya WebM üretir. Windows'ta Türkçe metin okuma sesi kuruluysa `Windows Türkçe (yerel)` seçeneği API anahtarı olmadan çalışır.

**Yazarak Video**, hazırlanan senaryonun her sahnesi için yerel Stable Diffusion görseli üretir. Windows'ta motor, `%LOCALAPPDATA%\PARS AI Studio\diffusion\sd-cli.exe` ve `sd15.safetensors` dosyalarını arar. Farklı konumlar için `PARS_SD_CLI` ve `PARS_SD_MODEL` ayarlarını kullanın. Yarım kalan bir projede **Eksik Görselleri Üret** ile devam edebilirsiniz.

**Yazarak Video** ekranında **Tek video** veya **Dizi bölümü** seçilir. Dizi adı yeni ise bölüm 1'den başlar. Aynı dizi adı kullanılırsa sonraki numara, önceki bölüm özetleri, son sahne ve bağlı karakter profilleri yeni senaryoya aktarılır.

Sosyal medya ekranı yerel yayın planı tutar ve yükleme sayfalarına yönlendirir. Paylaşımınızı yaptıktan sonra yayın bağlantısını ilgili kayda ekleyebilirsiniz. Canlı sosyal medya ölçümü ve otomatik yayın için ayrı platform entegrasyonları gerekir.
