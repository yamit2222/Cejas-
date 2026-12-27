package com.cejalia.app;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Guarda la foto en Imágenes/Cejalia o la comparte. No necesita permisos (Android 10 o superior). */
@CapacitorPlugin(name = "Galeria")
public class GaleriaPlugin extends Plugin {

    @PluginMethod
    public void guardar(PluginCall call) {
        ContentResolver resolver = getContext().getContentResolver();
        Uri uri = null;
        try {
            byte[] bytes = leer(call);
            ContentValues v = new ContentValues();
            v.put(MediaStore.Images.Media.DISPLAY_NAME, nombre(call));
            v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Cejalia");
            v.put(MediaStore.Images.Media.IS_PENDING, 1);
            uri = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
            if (uri == null) throw new IOException("No se pudo crear la imagen");
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("No se pudo escribir la imagen");
                out.write(bytes);
            }
            v.clear();
            v.put(MediaStore.Images.Media.IS_PENDING, 0);
            resolver.update(uri, v, null, null);
            call.resolve();
        } catch (Exception e) {
            if (uri != null) resolver.delete(uri, null, null);
            call.reject("No se pudo guardar", e);
        }
    }

    @PluginMethod
    public void compartir(PluginCall call) {
        try {
            byte[] bytes = leer(call);
            File dir = new File(getContext().getCacheDir(), "compartir");
            if (!dir.exists() && !dir.mkdirs()) throw new IOException("Sin espacio");
            borrar(dir);
            File file = new File(dir, nombre(call));
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/jpeg");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.setClipData(ClipData.newRawUri("", uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, "Compartir foto"));
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo compartir", e);
        }
    }

    /** Borra las fotos temporales que deja la app de cámara. */
    @PluginMethod
    public void limpiar(PluginCall call) {
        borrar(getContext().getExternalFilesDir(Environment.DIRECTORY_PICTURES));
        call.resolve();
    }

    private static void borrar(File dir) {
        File[] archivos = dir == null ? null : dir.listFiles();
        if (archivos != null) for (File f : archivos) if (f.isFile()) f.delete();
    }

    private static byte[] leer(PluginCall call) throws IOException {
        String datos = call.getString("datos");
        if (datos == null || datos.isEmpty()) throw new IOException("Imagen vacía");
        return Base64.decode(datos, Base64.DEFAULT);
    }

    private static String nombre(PluginCall call) {
        return call.getString("nombre", "Cejalia.jpg").replaceAll("[^A-Za-z0-9_.-]", "_");
    }
}
