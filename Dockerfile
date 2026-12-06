# Usamos una imagen base ligera de Nginx
FROM nginx:stable-alpine

# ¡LA CORRECCIÓN CRÍTICA!
# Usamos 'sed' para reemplazar el 'listen 80;' predeterminado de Nginx por 'listen 8080;' 
# Esto asegura que Nginx escuche en el puerto requerido por Cloud Run, resolviendo el error.
# También elimina la necesidad de crear el archivo nginx.conf aparte.
RUN sed -i 's/listen  *80;/listen 8080;/' /etc/nginx/conf.d/default.conf

# Sin esto nginx no manda Cache-Control y el navegador puede usar un script.js viejo durante semanas.
# "no-cache" no impide guardar en cache: obliga a preguntar al servidor si ha cambiado (respuesta 304 si no).
RUN sed -i '/location \/ {/a \        add_header Cache-Control "no-cache";' /etc/nginx/conf.d/default.conf

# Copiamos todo el contenido estático de tu carpeta 'app/'
COPY app/ /usr/share/nginx/html

# Documentamos el puerto (8080)
EXPOSE 8080

# Comando para iniciar Nginx
CMD ["nginx", "-g", "daemon off;"]