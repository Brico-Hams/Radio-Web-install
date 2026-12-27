(function (root) {
  "use strict";
  // Exact Spanish source text, followed by US English, French and German.
  // Hardware identifiers, confirmation tokens and imported user data are not translated.
  const entries = [
    ["Consultando FoxSDR…", "Checking FoxSDR…", "Consultation de FoxSDR…", "FoxSDR wird abgefragt…"],
    ["FoxSDR: fallo", "FoxSDR: fault", "FoxSDR : erreur", "FoxSDR: Fehler"],
    ["FoxSDR: activo", "FoxSDR: active", "FoxSDR : actif", "FoxSDR: aktiv"],
    ["FoxSDR: detenido", "FoxSDR: stopped", "FoxSDR : arrêté", "FoxSDR: gestoppt"],
    ["FoxSDR no disponible.", "FoxSDR unavailable.", "FoxSDR indisponible.", "FoxSDR nicht verfügbar."],
    ["Consultar FoxSDR", "Check FoxSDR", "Consulter FoxSDR", "FoxSDR abfragen"],
    ["FoxSDR", "FoxSDR", "FoxSDR", "FoxSDR"],
    ["URL de FoxSDR", "FoxSDR URL", "URL de FoxSDR", "FoxSDR-URL"],
    ["Abrir FoxSDR", "Open FoxSDR", "Ouvrir FoxSDR", "FoxSDR öffnen"],
    ["Cancelar invitación", "Cancel invitation", "Annuler l’invitation", "Einladung abbrechen"],
    ["Cliente web", "Web client", "Client web", "Web-Client"],
    ["Mostrar cliente web", "Show web client", "Afficher le client web", "Web-Client anzeigen"],
    ["Cerrar cliente web", "Close web client", "Fermer le client web", "Web-Client schließen"],
    ["Publicación HTTPS", "HTTPS publishing", "Publication HTTPS", "HTTPS-Bereitstellung"],
    ["Relé", "Relay", "Relais", "Relay"],
    ["Un relé permite a los clientes llegar a la estación desde fuera de la red local sin ver su tráfico: la conexión cifrada y la clave del agente se comprueban de extremo a extremo. Cambiar o quitar el relé apaga la TX de todas las radios.", "A relay lets clients reach the station from outside the local network without seeing its traffic: the encrypted connection and the agent key are checked end to end. Changing or removing the relay switches TX off on every radio.", "Un relais permet aux clients d’atteindre la station depuis l’extérieur du réseau local sans voir son trafic : la connexion chiffrée et la clé de l’agent sont vérifiées de bout en bout. Modifier ou retirer le relais coupe l’émission de toutes les radios.", "Ein Relay lässt Clients die Station von außerhalb des lokalen Netzes erreichen, ohne den Datenverkehr zu sehen: Die verschlüsselte Verbindung und der Agentenschlüssel werden Ende zu Ende geprüft. Ändern oder Entfernen des Relays schaltet das Senden aller Funkgeräte aus."],
    ["Dirección del relé (nombre o IPv4, con puerto opcional)", "Relay address (name or IPv4, optional port)", "Adresse du relais (nom ou IPv4, port facultatif)", "Relay-Adresse (Name oder IPv4, Port optional)"],
    ["Secreto de la estación en el relé", "Station secret at the relay", "Secret de la station sur le relais", "Stationsgeheimnis am Relay"],
    ["Guardar relé", "Save relay", "Enregistrer le relais", "Relay speichern"],
    ["Quitar relé", "Remove relay", "Retirer le relais", "Relay entfernen"],
    ["No hay relé configurado.", "No relay is configured.", "Aucun relais n’est configuré.", "Es ist kein Relay konfiguriert."],
    ["Relé conectado.", "Relay connected.", "Relais connecté.", "Relay verbunden."],
    ["Relé configurado, sin conexión.", "Relay configured, not connected.", "Relais configuré, non connecté.", "Relay konfiguriert, nicht verbunden."],
    ["Relé guardado. La TX de todas las radios queda apagada.", "Relay saved. TX is off on every radio.", "Relais enregistré. L’émission de toutes les radios est coupée.", "Relay gespeichert. Das Senden aller Funkgeräte ist aus."],
    ["Relé quitado. La TX de todas las radios queda apagada.", "Relay removed. TX is off on every radio.", "Relais retiré. L’émission de toutes les radios est coupée.", "Relay entfernt. Das Senden aller Funkgeräte ist aus."],
    ["La petición del relé no es válida.", "The relay request is not valid.", "La requête du relais n’est pas valide.", "Die Relay-Anfrage ist ungültig."],
    ["La dirección del relé debe ser un nombre de host o una IPv4, con un puerto opcional de 1 a 65535.", "The relay address must be a host name or an IPv4 address, with an optional port from 1 to 65535.", "L’adresse du relais doit être un nom d’hôte ou une IPv4, avec un port facultatif de 1 à 65535.", "Die Relay-Adresse muss ein Hostname oder eine IPv4-Adresse sein, optional mit Port von 1 bis 65535."],
    ["El secreto del relé necesita de 16 a 128 caracteres (letras, cifras y . _ ~ + / = -).", "The relay secret needs 16 to 128 characters (letters, digits and . _ ~ + / = -).", "Le secret du relais doit comporter de 16 à 128 caractères (lettres, chiffres et . _ ~ + / = -).", "Das Relay-Geheimnis braucht 16 bis 128 Zeichen (Buchstaben, Ziffern und . _ ~ + / = -)."],
    ["URL de la estación", "Station URL", "URL de la station", "Stations-URL"],
    ["Publicar en la red local", "Publish on the local network", "Publier sur le réseau local", "Im lokalen Netz bereitstellen"],
    ["Verificar conexión HTTPS", "Verify HTTPS connection", "Vérifier la connexion HTTPS", "HTTPS-Verbindung prüfen"],
    ["Huella SHA-256 de la clave del agente", "Agent key SHA-256 fingerprint", "Empreinte SHA-256 de la clé de l’agent", "SHA-256-Fingerabdruck des Agentenschlüssels"],
    ["Cuenta local", "Local account", "Compte local", "Lokales Konto"],
    ["Usuario", "Username", "Nom d’utilisateur", "Benutzername"],
    ["Contraseña", "Password", "Mot de passe", "Passwort"],
    ["Entrar con cuenta local", "Sign in with a local account", "Se connecter avec un compte local", "Mit lokalem Konto anmelden"],
    ["Acceso federado", "Federated sign-in", "Connexion fédérée", "Föderierte Anmeldung"],
    ["Entrar con Google", "Sign in with Google", "Se connecter avec Google", "Mit Google anmelden"],
    ["Entrar con Microsoft", "Sign in with Microsoft", "Se connecter avec Microsoft", "Mit Microsoft anmelden"],
    ["Contraseña nueva", "New password", "Nouveau mot de passe", "Neues Passwort"],
    ["Vincular Google", "Link Google", "Associer Google", "Google verknüpfen"],
    ["Vincular Microsoft", "Link Microsoft", "Associer Microsoft", "Microsoft verknüpfen"],
    ["Consola de radio", "Radio console", "Console radio", "Funkkonsole"],
    ["Abrir en otra pestaña", "Open in another tab", "Ouvrir dans un autre onglet", "In einem anderen Tab öffnen"],
    ["Cerrar consola", "Close console", "Fermer la console", "Konsole schließen"],
    ["No se pudo iniciar el cliente local.", "Could not start the local client.", "Impossible de démarrer le client local.", "Der lokale Client konnte nicht gestartet werden."],
    ["Configuración del agente", "Agent configuration", "Configuration de l’agent", "Agent-Konfiguration"],
    ["Detectar entradas de audio", "Detect audio inputs", "Détecter les entrées audio", "Audioeingänge erkennen"],
    ["Usar RigPlane local", "Use local RigPlane", "Utiliser RigPlane en local", "Lokales RigPlane verwenden"],
    ["Probar CAT local", "Test local CAT", "Tester le CAT local", "Lokales CAT testen"],
    ["Suavizar traza", "Smooth trace", "Lisser la courbe", "Kurve glätten"],
    ["SmartSDR · Espectro RF con escala relativa", "SmartSDR · Relative RF spectrum", "SmartSDR · Spectre RF à échelle relative", "SmartSDR · HF-Spektrum mit relativer Skala"],
    ["Desplazamiento RF del espectro (Hz)", "Spectrum RF offset (Hz)", "Décalage RF du spectre (Hz)", "HF-Versatz des Spektrums (Hz)"],
    ["Puerto local I/Q RTL-TCP","Local RTL-TCP I/Q port","Port local I/Q RTL-TCP","Lokaler RTL-TCP-I/Q-Port"],
    ["Puerto local de espectro SDRangel","Local SDRangel spectrum port","Port local du spectre SDRangel","Lokaler SDRangel-Spektrumport"],
    ["Accesorios","Accessories","Accessoires","Zubehör"],
    ["Fija","Fixed","Fixe","Fest"],
    ["Dinámica (sintonía por motor, como ATAS)","Dynamic (motor-tuned, like ATAS)","Dynamique (accord motorisé, comme ATAS)","Dynamisch (motorabgestimmt, wie ATAS)"],
    ["Acoplador de antena","Antenna tuner","Coupleur d’antenne","Antennentuner"],
    ["Potencia nominal de la radio para la sintonía (W)","Radio rated power for tuning (W)","Puissance nominale de la radio pour l’accord (W)","Nennleistung des Funkgeräts für die Abstimmung (W)"],
    ["Amplificador lineal","Linear amplifier","Amplificateur linéaire","Linearendstufe"],
    ["Potencia de salida del amplificador (W)","Amplifier output power (W)","Puissance de sortie de l’amplificateur (W)","Ausgangsleistung der Endstufe (W)"],
    ["Ninguno","None","Aucun","Keiner"],
    ["Solo se ofrecen los equipos que encajan con el modelo elegido. Cambiar los accesorios desactiva la TX de esta radio hasta que la vuelvas a activar. El enlace del amplificador y su permiso de OPERATE solo se cambian en el archivo local.","Only devices that fit the chosen model are offered. Changing the accessories switches this radio's TX off until you enable it again. The amplifier link and its OPERATE permission are only changed in the local file.","Seuls les appareils compatibles avec le modèle choisi sont proposés. Modifier les accessoires désactive l’émission de cette radio jusqu’à ce que vous la réactiviez. La liaison de l’amplificateur et son autorisation OPERATE ne se modifient que dans le fichier local.","Es werden nur Geräte angeboten, die zum gewählten Modell passen. Eine Änderung des Zubehörs schaltet das Senden dieses Funkgeräts ab, bis Sie es wieder freigeben. Die Verbindung der Endstufe und ihre OPERATE-Freigabe werden nur in der lokalen Datei geändert."],
    ["SDR++ Server local (puerto 5259)","Local SDR++ Server (port 5259)","Serveur SDR++ local (port 5259)","Lokaler SDR++ Server (Port 5259)"],
    ["El puente CAT solo admite control RX y consulta del estado PTT.","The CAT bridge only supports RX control and reading PTT status.","La passerelle CAT permet uniquement la commande RX et la lecture de l’état PTT.","Die CAT-Brücke unterstützt nur RX-Steuerung und das Abfragen des PTT-Status."],
    ["Fabricante","Manufacturer","Fabricant","Hersteller"],
    ["Familia","Family","Famille","Familie"],
    ["Modelo","Model","Modèle","Modell"],
    ["Conexión CAT","CAT connection","Connexion CAT","CAT-Verbindung"],
    ["USB / puerto serie","USB / serial port","USB / port série","USB / serielle Schnittstelle"],
    ["LAN / puente rigctld","LAN / rigctld bridge","LAN / passerelle rigctld","LAN / rigctld-Brücke"],
    ["Puerto COM o dispositivo serie del agente","Agent COM port or serial device","Port COM ou périphérique série de l’agent","COM-Port oder serielles Gerät des Agenten"],
    ["Puertos detectados","Detected ports","Ports détectés","Erkannte Anschlüsse"],
    ["Detecta los puertos para elegir uno","Detect ports to choose one","Détectez les ports pour en choisir un","Anschlüsse erkennen und einen auswählen"],
    ["Detectar puertos","Detect ports","Détecter les ports","Anschlüsse erkennen"],
    ["Velocidad CAT (baud)","CAT speed (baud)","Vitesse CAT (bauds)","CAT-Geschwindigkeit (Baud)"],
    ["Dirección IPv4 o localhost del puente CAT","CAT bridge IPv4 address or localhost","Adresse IPv4 ou localhost de la passerelle CAT","IPv4-Adresse oder localhost der CAT-Brücke"],
    ["Puerto TCP del puente CAT","CAT bridge TCP port","Port TCP de la passerelle CAT","TCP-Port der CAT-Brücke"],
    ["Entrada de audio RX del agente (opcional)","Agent RX audio input (optional)","Entrée audio RX de l’agent (facultative)","RX-Audioeingang des Agenten (optional)"],
    ["Guardar radio","Save radio","Enregistrer la radio","Funkgerät speichern"],
    ["Nueva radio","New radio","Nouvelle radio","Neues Funkgerät"],
    ["Sin acceso","No access","Aucun accès","Kein Zugriff"],
    ["Escucha","Listen only","Écoute seule","Nur Empfang"],
    ["Control RX","RX control","Commande RX","RX-Steuerung"],
    ["No tienes radios asignadas.","No radios are assigned to you.","Aucune radio ne vous est attribuée.","Dir sind keine Funkgeräte zugewiesen."],
    ["Todos los fabricantes","All manufacturers","Tous les fabricants","Alle Hersteller"],
    ["Todas las familias","All families","Toutes les familles","Alle Familien"],
    ["Selecciona un modelo","Select a model","Sélectionnez un modèle","Modell auswählen"],
    ["Selecciona un puerto","Select a port","Sélectionnez un port","Anschluss auswählen"],
    ["Valor del perfil","Profile default","Valeur du profil","Profilvorgabe"],
    ["Asigna un rol a cada operador por radio. El PIN de administración local gestiona estas asignaciones.","Assign a role to each operator for each radio. The local admin PIN manages these assignments.","Attribuez un rôle par opérateur et par radio. Le code PIN d’administration locale protège ces attributions.","Weise jeder Person pro Funkgerät eine Rolle zu. Die lokale Admin-PIN schützt diese Zuweisungen."],
    ["{0}: Candidata Bricohams {1} v{2}, {3} bytes (BETA, sin prueba de arranque en radio). SHA-256 local {4}. No acredita autenticidad ni compatibilidad fisica.", "{0}: Bricohams candidate {1} v{2}, {3} bytes (BETA, no boot test on a radio). Local SHA-256 {4}. Does not prove authenticity or physical compatibility.", "{0} : candidate Bricohams {1} v{2}, {3} octets (BÊTA, sans test de démarrage sur radio). SHA-256 local {4}. Ne prouve ni authenticité ni compatibilité physique.", "{0}: Bricohams-Kandidat {1} v{2}, {3} Bytes (BETA, keine Startprüfung am Funkgerät). Lokales SHA-256 {4}. Belegt weder Echtheit noch physische Kompatibilität."],
    ["Diagnostico tecnico sin datos personales", "Technical diagnostics without personal data", "Diagnostic technique sans données personnelles", "Technische Diagnose ohne personenbezogene Daten"],
    ["Revisar informe tecnico", "Review technical report", "Examiner le rapport technique", "Technischen Bericht prüfen"],
    ["Descargar informe tecnico", "Download technical report", "Télécharger le rapport technique", "Technischen Bericht herunterladen"],
    ["Borrar registros tecnicos locales", "Clear local technical logs", "Effacer les journaux techniques locaux", "Lokale technische Protokolle löschen"],
    ["Enviar una vez mediante el host local autorizado", "Send once through the authorized local host", "Envoyer une fois via l’hôte local autorisé", "Einmal über den autorisierten lokalen Host senden"],
    ["No hay registros tecnicos.", "No technical logs available.", "Aucun journal technique disponible.", "Keine technischen Protokolle vorhanden."],
    ["El receptor HTTPS ha confirmado la recepcion del informe.", "The HTTPS receiver acknowledged receipt of the report.", "Le récepteur HTTPS a confirmé la réception du rapport.", "Der HTTPS-Empfänger hat den Berichtsempfang bestätigt."],
    ["Entrega no confirmada. Configura el receptor y consentimiento del host local, o descarga e importa el informe en el cliente HTTPS.", "Delivery unconfirmed. Configure the local host receiver and consent, or download and import the report in the HTTPS client.", "Livraison non confirmée. Configurez le récepteur et le consentement de l’hôte local, ou téléchargez et importez le rapport dans le client HTTPS.", "Zustellung unbestätigt. Empfänger und Zustimmung am lokalen Host konfigurieren oder Bericht herunterladen und im HTTPS-Client importieren."],
    ["No se pudo guardar el registro local; registro acotado en memoria.", "Local log could not be stored; bounded in-memory log only.", "Impossible de sauvegarder le journal local ; journal limité en mémoire.", "Lokales Protokoll nicht speicherbar; nur begrenztes Protokoll im Arbeitsspeicher."],
    ["Registro local acotado; sin tokens, indicativos, QSO, frecuencias, audio, ubicacion ni identificadores del dispositivo. Revisa el JSON antes de enviarlo. El receptor HTTPS puede conocer la IP y metadatos de conexion. En Pages descarga el informe e importalo en Configuracion del cliente HTTPS; no se debilita la CSP ni se usa GitHub como receptor.",
      "Bounded local log; no tokens, callsigns, QSOs, frequencies, audio, location or device identifiers. Review JSON before sending. The HTTPS receiver may know the IP and connection metadata. On Pages download the report and import it in HTTPS client Settings; CSP is not weakened and GitHub is not a receiver.",
      "Journal local limité ; sans jetons, indicatifs, QSO, fréquences, audio, localisation ni identifiants d’appareil. Examinez le JSON avant l’envoi. Le récepteur HTTPS peut connaître l’IP et les métadonnées de connexion. Sur Pages, téléchargez le rapport et importez-le dans la configuration du client HTTPS ; la CSP reste intacte et GitHub n’est pas récepteur.",
      "Begrenztes lokales Protokoll; keine Tokens, Rufzeichen, QSOs, Frequenzen, Audiodaten, Standorte oder Gerätekennungen. JSON vor dem Senden prüfen. Der HTTPS-Empfänger kann IP und Verbindungsmetadaten kennen. Auf Pages Bericht herunterladen und in HTTPS-Client-Einstellungen importieren; CSP bleibt unverändert und GitHub ist kein Empfänger."],
    ["RadiCodex - Administración de la estación", "RadiCodex - Station administration", "RadiCodex - Administration de la station", "RadiCodex - Stationsverwaltung"],
    ["Administración de la estación", "Station administration", "Administration de la station", "Stationsverwaltung"],
    ["Solo funciona en este PC. Esta página no controla la radio ni otros equipos: para eso hace falta un cliente dado de alta.", "Works only on this PC. This page does not control the radio or other equipment: that needs an enrolled client.", "Fonctionne uniquement sur ce PC. Cette page ne commande ni la radio ni d’autres équipements : il faut pour cela un client enregistré.", "Funktioniert nur auf diesem PC. Diese Seite steuert weder das Funkgerät noch andere Geräte: Dafür ist ein angemeldeter Client nötig."],
    ["Crear el PIN de administrador", "Create the admin PIN", "Créer le code PIN d’administration", "Admin-PIN erstellen"],
    ["El PIN tiene de 8 a 64 caracteres. Solo se guarda una versión protegida.", "The PIN has 8 to 64 characters. Only a protected version is stored.", "Le code PIN comporte de 8 à 64 caractères. Seule une version protégée est enregistrée.", "Die PIN hat 8 bis 64 Zeichen. Nur eine geschützte Fassung wird gespeichert."],
    ["Código de un solo uso", "One-time code", "Code à usage unique", "Einmalcode"],
    ["Escribe el código de un solo uso. Lo encontrarás en la consola o en el archivo", "Enter the one-time code. You will find it on the console or in the file", "Saisissez le code à usage unique. Vous le trouverez dans la console ou dans le fichier", "Gib den Einmalcode ein. Du findest ihn in der Konsole oder in der Datei"],
    ["PIN nuevo", "New PIN", "Nouveau code PIN", "Neue PIN"],
    ["Crear PIN", "Create PIN", "Créer le code PIN", "PIN erstellen"],
    ["PIN de administrador", "Admin PIN", "Code PIN d’administration", "Admin-PIN"],
    ["Activar el modo multioperador", "Activate multi-operator mode", "Activer le mode multi-opérateur", "Mehrbenutzerbetrieb aktivieren"],
    ["Se hace una copia cifrada, la TX queda apagada y las claves actuales del propietario y de los invitados dejan de dar acceso. El agente se detiene y no vuelve a arrancar solo.", "An encrypted backup is made, TX stays off and the current owner and guest keys stop giving access. The agent stops and does not start again by itself.", "Une sauvegarde chiffrée est créée, l’émission reste désactivée et les clés actuelles du propriétaire et des invités ne donnent plus accès. L’agent s’arrête et ne redémarre pas tout seul.", "Eine verschlüsselte Sicherung wird erstellt, TX bleibt aus und die bisherigen Schlüssel von Besitzer und Gästen geben keinen Zugang mehr. Der Agent stoppt und startet nicht von selbst neu."],
    ["Nombre del agente", "Agent name", "Nom de l’agent", "Name des Agenten"],
    ["Nombre de la estación", "Station name", "Nom de la station", "Name der Station"],
    ["Zona horaria", "Time zone", "Fuseau horaire", "Zeitzone"],
    ["Red local", "Local network", "Réseau local", "Lokales Netzwerk"],
    ["Contraseña de la copia", "Backup password", "Mot de passe de la sauvegarde", "Passwort der Sicherung"],
    ["Operadores", "Operators", "Opérateurs", "Operatoren"],
    ["Nombre (opcional)", "Name (optional)", "Nom (facultatif)", "Name (optional)"],
    ["Añadir operador", "Add operator", "Ajouter un opérateur", "Operator hinzufügen"],
    ["Dar de alta un cliente", "Enroll a client", "Enregistrer un client", "Client anmelden"],
    ["Operador", "Operator", "Opérateur", "Operator"],
    ["Crear invitación", "Create invitation", "Créer une invitation", "Einladung erstellen"],
    ["Sirve para dar de alta un cliente durante 5 minutos. No lo compartas ni lo guardes.", "It enrolls one client within 5 minutes. Do not share or store it.", "Il permet d’enregistrer un client pendant 5 minutes. Ne le partagez pas et ne le conservez pas.", "Damit lässt sich 5 Minuten lang ein Client anmelden. Nicht weitergeben und nicht speichern."],
    ["Altas pendientes", "Pending enrollments", "Enregistrements en attente", "Ausstehende Anmeldungen"],
    ["Clientes", "Clients", "Clients", "Clients"],
    ["Una radio nueva no tiene permisos para nadie hasta que se los des. Después de añadirla, configúrala en la estación y reinicia.", "A new radio has no permissions for anyone until you grant them. After adding it, configure it in the station and restart.", "Une nouvelle radio n’a d’autorisation pour personne tant que vous ne les donnez pas. Après l’avoir ajoutée, configurez-la dans la station et redémarrez.", "Ein neues Funkgerät hat für niemanden Berechtigungen, bis du sie erteilst. Konfiguriere es nach dem Hinzufügen in der Station und starte neu."],
    ["Identificador de la radio", "Radio identifier", "Identifiant de la radio", "Kennung des Funkgeräts"],
    ["Estación", "Station", "Station", "Station"],
    ["Añadir radio", "Add radio", "Ajouter une radio", "Funkgerät hinzufügen"],
    ["Radio añadida.", "Radio added.", "Radio ajoutée.", "Funkgerät hinzugefügt."],
    ["Esa radio ya está registrada.", "That radio is already registered.", "Cette radio est déjà enregistrée.", "Dieses Funkgerät ist bereits registriert."],
    ["El identificador de la radio no es válido (letras, cifras, guion y guion bajo; hasta 64).", "The radio identifier is not valid (letters, digits, hyphen and underscore; up to 64).", "L’identifiant de la radio n’est pas valide (lettres, chiffres, tiret et tiret bas ; jusqu’à 64).", "Die Kennung des Funkgeräts ist ungültig (Buchstaben, Ziffern, Bindestrich und Unterstrich; bis zu 64)."],
    ["La estación no existe.", "The station does not exist.", "La station n’existe pas.", "Die Station existiert nicht."],
    ["La estación ha alcanzado el máximo de radios.", "The station has reached its maximum number of radios.", "La station a atteint le nombre maximal de radios.", "Die Station hat die maximale Anzahl an Funkgeräten erreicht."],
    ["La copia va cifrada. No incluye el PIN ni las claves privadas.", "The backup is encrypted. It does not include the PIN or the private keys.", "La sauvegarde est chiffrée. Elle n’inclut ni le code PIN ni les clés privées.", "Die Sicherung ist verschlüsselt. Sie enthält weder die PIN noch die privaten Schlüssel."],
    ["Hacer copia", "Make backup", "Créer une sauvegarde", "Sicherung erstellen"],
    ["Cambiar el PIN", "Change the PIN", "Changer le code PIN", "PIN ändern"],
    ["PIN actual", "Current PIN", "Code PIN actuel", "Aktuelle PIN"],
    ["Salir", "Sign out", "Se déconnecter", "Abmelden"],
    ["Detener estación", "Stop station", "Arrêter la station", "Station beenden"],
    ["¿Detener la estación? Se cierran la radio, rigctld y las conexiones. Para volver a usarla hay que arrancarla de nuevo en este PC.", "Stop the station? The radio, rigctld and the connections are closed. To use it again, start it on this PC.", "Arrêter la station ? La radio, rigctld et les connexions sont fermés. Pour la réutiliser, redémarrez-la sur ce PC.", "Station beenden? Funkgerät, rigctld und Verbindungen werden geschlossen. Um sie wieder zu nutzen, starte sie auf diesem PC neu."],
    ["Sí, detener", "Yes, stop", "Oui, arrêter", "Ja, beenden"],
    ["Estación detenida. Ya puedes cerrar esta página.", "Station stopped. You can close this page now.", "Station arrêtée. Vous pouvez fermer cette page.", "Station beendet. Du kannst diese Seite jetzt schließen."],
    ["Este enlace es secreto.", "This link is secret.", "Ce lien est secret.", "Dieser Link ist geheim."],
    ["El PIN tiene de 8 a 64 caracteres.", "The PIN has 8 to 64 characters.", "Le code PIN comporte de 8 à 64 caractères.", "Die PIN hat 8 bis 64 Zeichen."],
    ["Ya existe un PIN de administrador.", "An admin PIN already exists.", "Un code PIN d’administration existe déjà.", "Es gibt bereits eine Admin-PIN."],
    ["PIN incorrecto.", "Wrong PIN.", "Code PIN incorrect.", "Falsche PIN."],
    ["Demasiados PIN incorrectos: espera 15 minutos.", "Too many wrong PINs: wait 15 minutes.", "Trop de codes PIN incorrects : attendez 15 minutes.", "Zu viele falsche PINs: 15 Minuten warten."],
    ["La contraseña de la copia necesita al menos 12 caracteres.", "The backup password needs at least 12 characters.", "Le mot de passe de la sauvegarde doit comporter au moins 12 caractères.", "Das Passwort der Sicherung braucht mindestens 12 Zeichen."],
    ["Arranca el agente para crear invitaciones o confirmar altas.", "Start the agent to create invitations or confirm enrollments.", "Démarrez l’agent pour créer des invitations ou confirmer des enregistrements.", "Starte den Agenten, um Einladungen zu erstellen oder Anmeldungen zu bestätigen."],
    ["La sesión ha caducado. Vuelve a entrar.", "The session has expired. Sign in again.", "La session a expiré. Reconnectez-vous.", "Die Sitzung ist abgelaufen. Bitte erneut anmelden."],
    ["El número no coincide. El alta se ha cancelado.", "The number does not match. The enrollment was cancelled.", "Le numéro ne correspond pas. L’enregistrement a été annulé.", "Die Nummer stimmt nicht überein. Die Anmeldung wurde abgebrochen."],
    ["El modo multioperador ya está activo.", "Multi-operator mode is already active.", "Le mode multi-opérateur est déjà actif.", "Der Mehrbenutzerbetrieb ist bereits aktiv."],
    ["Detén el agente antes de seguir.", "Stop the agent before continuing.", "Arrêtez l’agent avant de continuer.", "Stoppe den Agenten, bevor du fortfährst."],
    ["No se ha podido completar la acción.", "The action could not be completed.", "L’action n’a pas pu être effectuée.", "Die Aktion konnte nicht ausgeführt werden."],
    ["Anular", "Revoke", "Révoquer", "Widerrufen"],
    ["Guardar permisos", "Save permissions", "Enregistrer les autorisations", "Berechtigungen speichern"],
    ["Permisos guardados.", "Permissions saved.", "Autorisations enregistrées.", "Berechtigungen gespeichert."],
    ["Escuchar", "Listen", "Écouter", "Hören"],
    ["Controlar", "Control", "Commander", "Steuern"],
    ["Confirmar", "Confirm", "Confirmer", "Bestätigen"],
    ["Número que muestra el cliente", "Number shown by the client", "Numéro affiché par le client", "Vom Client angezeigte Nummer"],
    ["Rechazar", "Reject", "Refuser", "Ablehnen"],
    ["PIN cambiado. Vuelve a entrar.", "PIN changed. Sign in again.", "Code PIN modifié. Reconnectez-vous.", "PIN geändert. Bitte erneut anmelden."],
    ["Copia guardada junto a la configuración:", "Backup saved next to the configuration:", "Sauvegarde enregistrée à côté de la configuration :", "Sicherung neben der Konfiguration gespeichert:"],
    ["Modo multioperador activado. Arranca la estación cuando quieras. Copia del modo anterior:", "Multi-operator mode activated. Start the station whenever you like. Backup of the previous mode:", "Mode multi-opérateur activé. Démarrez la station quand vous voulez. Sauvegarde du mode précédent :", "Mehrbenutzerbetrieb aktiviert. Starte die Station, wann du willst. Sicherung des vorherigen Modus:"],
    ["activo", "active", "actif", "aktiv"],
    ["suspendido", "suspended", "suspendu", "ausgesetzt"],
    ["anulado", "revoked", "révoqué", "widerrufen"],
    ["Abrir la administración", "Open administration", "Ouvrir l’administration", "Verwaltung öffnen"],
    ["Administración abierta en otra pestaña.", "Administration opened in another tab.", "Administration ouverte dans un autre onglet.", "Verwaltung in einem anderen Tab geöffnet."],
    ["Transmisión", "Transmission", "Émission", "Senden"],
    ["Potencia máxima de la radio (W)", "Radio maximum output (W)", "Puissance maximale de la radio (W)", "Maximale Ausgangsleistung des Funkgeräts (W)"],
    ["Es la potencia máxima de salida de la radio, no un límite. Los límites se fijan por operador.", "This is the radio's maximum output power, not a limit. Limits are set per operator.", "C’est la puissance de sortie maximale de la radio, pas une limite. Les limites se fixent par opérateur.", "Dies ist die maximale Ausgangsleistung des Funkgeräts, kein Limit. Limits werden pro Operator festgelegt."],
    ["Esta radio tiene un límite de tiempo de TX propio (TOT) o un corte físico independiente del PC.", "This radio has its own TX time limit (TOT) or a physical cut-off independent of the PC.", "Cette radio a sa propre limite de durée d’émission (TOT) ou une coupure physique indépendante du PC.", "Dieses Funkgerät hat ein eigenes Sendezeitlimit (TOT) oder eine vom PC unabhängige physische Abschaltung."],
    ["Si comparte antena o amplificador con otra radio, hay un bloqueo físico que impide que transmitan a la vez", "If it shares an antenna or amplifier with another radio, a physical interlock prevents them from transmitting at the same time", "S’il partage une antenne ou un amplificateur avec une autre radio, un verrouillage physique les empêche d’émettre en même temps", "Wenn es sich Antenne oder Verstärker mit einem anderen Funkgerät teilt, verhindert eine physische Sperre, dass beide gleichzeitig senden"],
    ["No hay más accesos remotos a esta red que el relé de RadiCodex.", "There is no remote access to this network other than the RadiCodex relay.", "Il n’y a pas d’autre accès distant à ce réseau que le relais RadiCodex.", "Es gibt keinen anderen Fernzugang zu diesem Netzwerk als das RadiCodex-Relais."],
    ["Activar TX", "Enable TX", "Activer l’émission", "Senden aktivieren"],
    ["Desactivar TX", "Disable TX", "Désactiver l’émission", "Senden deaktivieren"],
    ["Preflight", "Preflight", "Preflight", "Preflight"],
    ["Cargando…", "Loading…", "Chargement…", "Wird geladen…"],
    ["Validada", "Validated", "Validée", "Bestätigt"],
    ["Sin preflight (aviso): sigue disponible hasta que la valides", "No preflight (warning): stays available until you validate it", "Sans preflight (avertissement) : reste disponible jusqu’à ce que tu la valides", "Ohne Preflight (Warnung): bleibt verfügbar, bis du es bestätigst"],
    ["Pendiente: no se ofrece en remoto hasta validar un preflight", "Pending: not offered remotely until a preflight is validated", "En attente : pas proposée à distance avant la validation d’un preflight", "Ausstehend: wird remote erst nach einem bestätigten Preflight angeboten"],
    ["Configuración cambiada: vuelve a pasar el preflight", "Configuration changed: run the preflight again", "Configuration modifiée : refais le preflight", "Konfiguration geändert: Führe den Preflight erneut aus"],
    ["Voz (tono 1 kHz, 3 s)", "Voice (1 kHz tone, 3 s)", "Voix (tonalité 1 kHz, 3 s)", "Sprache (1-kHz-Ton, 3 s)"],
    ["CW (TEST)", "CW (TEST)", "CW (TEST)", "CW (TEST)"],
    ["FT8 (DE indicativo)", "FT8 (DE callsign)", "FT8 (DE indicatif)", "FT8 (DE Rufzeichen)"],
    ["FT4 (DE indicativo)", "FT4 (DE callsign)", "FT4 (DE indicatif)", "FT4 (DE Rufzeichen)"],
    ["Frecuencia de la prueba (kHz)", "Test frequency (kHz)", "Fréquence du test (kHz)", "Testfrequenz (kHz)"],
    ["Límite de potencia de la prueba (W); ajusta la potencia en la propia radio", "Test power limit (W); set the power on the radio itself", "Limite de puissance du test (W) ; règle la puissance sur la radio elle-même", "Leistungsgrenze des Tests (W); stelle die Leistung am Funkgerät selbst ein"],
    ["ROE máxima", "Maximum SWR", "ROS maximal", "Maximales SWR"],
    ["Indicativo del titular (para FT8/FT4)", "Owner callsign (for FT8/FT4)", "Indicatif du titulaire (pour FT8/FT4)", "Rufzeichen des Inhabers (für FT8/FT4)"],
    ["Estoy delante de la estación.", "I am at the station.", "Je suis devant la station.", "Ich bin an der Station."],
    ["Hay una carga ficticia o una antena adecuada conectada a esta radio.", "A dummy load or a suitable antenna is connected to this radio.", "Une charge fictive ou une antenne adaptée est branchée sur cette radio.", "Eine Dummy-Load oder eine geeignete Antenne ist an dieses Funkgerät angeschlossen."],
    ["Iniciar preflight", "Start preflight", "Lancer le preflight", "Preflight starten"],
    ["Validar", "Validate", "Valider", "Bestätigen"],
    ["Preflight en marcha.", "Preflight running.", "Preflight en cours.", "Preflight läuft."],
    ["Radio validada para el acceso remoto con los modos que pasaron.", "Radio validated for remote access with the modes that passed.", "Radio validée pour l’accès distant avec les modes réussis.", "Funkgerät für den Fernzugriff mit den bestandenen Betriebsarten bestätigt."],
    ["Prueba la recepción y cada modo de TX por el mismo camino que los operadores remotos. La potencia solo se lee: nunca se cambia desde aquí.", "Tests reception and each TX mode through the same path as remote operators. Power is only read: it is never changed from here.", "Teste la réception et chaque mode d’émission par le même chemin que les opérateurs distants. La puissance est seulement lue : elle n’est jamais changée d’ici.", "Prüft den Empfang und jede Sendeart über denselben Weg wie die Remote-Operatoren. Die Leistung wird nur gelesen, nie von hier geändert."],
    ["Informes (solo en este PC)", "Reports (on this PC only)", "Rapports (uniquement sur ce PC)", "Berichte (nur auf diesem PC)"],
    ["Esta radio no admite este modo por el camino remoto (sin salida de audio, sin orden CW o con la CW remota desactivada).", "This radio does not support this mode over the remote path (no audio output, no CW command, or remote CW switched off).", "Cette radio ne prend pas en charge ce mode par le chemin distant (pas de sortie audio, pas de commande CW ou CW à distance désactivée).", "Dieses Funkgerät unterstützt diese Betriebsart über den Remote-Weg nicht (kein Audioausgang, kein CW-Befehl oder Remote-CW ausgeschaltet)."],
    ["Activa antes la TX de esta radio.", "Switch on TX for this radio first.", "Active d’abord l’émission de cette radio.", "Schalte zuerst das Senden für dieses Funkgerät ein."],
    ["La radio está en uso, transmitiendo o sin recepción confirmada.", "The radio is in use, transmitting or without confirmed reception.", "La radio est utilisée, en émission ou sans réception confirmée.", "Das Funkgerät ist belegt, sendet oder hat keinen bestätigten Empfang."],
    ["Ya hay un preflight en marcha en esta radio.", "A preflight is already running on this radio.", "Un preflight est déjà en cours sur cette radio.", "Auf diesem Funkgerät läuft bereits ein Preflight."],
    ["Falta marcar la casilla «Estoy delante de la estación».", "Tick the box “I am at the station.” first.", "Coche d’abord la case « Je suis devant la station ».", "Setze zuerst das Häkchen „Ich bin an der Station“."],
    ["Falta marcar la casilla «Hay una carga ficticia o una antena adecuada conectada a esta radio».", "Tick the box “A dummy load or a suitable antenna is connected to this radio.” first.", "Coche d’abord la case « Une charge fictive ou une antenne adaptée est branchée sur cette radio ».", "Setze zuerst das Häkchen „Eine Dummy-Load oder eine geeignete Antenne ist an dieses Funkgerät angeschlossen“."],
    ["Faltan las declaraciones del titular (presente y carga ficticia).", "The owner’s declarations are missing (present, and dummy load).", "Il manque les déclarations du titulaire (présence et charge fictive).", "Es fehlen die Erklärungen des Inhabers (anwesend und Kunstantenne)."],
    ["Frecuencia fuera de las bandas permitidas. Escríbela en kHz y sin punto de miles, por ejemplo 14200.", "The frequency is outside the allowed bands. Type it in kHz without a thousands separator, for example 14200.", "Fréquence hors des bandes autorisées. Écris-la en kHz sans séparateur de milliers, par exemple 14200.", "Die Frequenz liegt außerhalb der erlaubten Bänder. Gib sie in kHz ohne Tausenderpunkt ein, zum Beispiel 14200."],
    ["Límite de potencia no válido.", "The power limit is not valid.", "Limite de puissance non valide.", "Die Leistungsgrenze ist ungültig."],
    ["Límite de ROE no válido (1,5 a 3,0).", "The SWR limit is not valid (1.5 to 3.0).", "Limite de ROS non valide (1,5 à 3,0).", "Die SWR-Grenze ist ungültig (1,5 bis 3,0)."],
    ["Marca al menos un modo que admita esta radio.", "Choose at least one mode that this radio supports.", "Choisis au moins un mode pris en charge par cette radio.", "Wähle mindestens eine Betriebsart, die dieses Funkgerät unterstützt."],
    ["Indicativo no válido.", "The callsign is not valid.", "Indicatif non valide.", "Das Rufzeichen ist ungültig."],
    ["FT8/FT4 necesitan el indicativo del titular.", "FT8/FT4 need the owner’s callsign.", "FT8/FT4 nécessitent l’indicatif du titulaire.", "FT8/FT4 brauchen das Rufzeichen des Inhabers."],
    ["El indicativo no se puede codificar en FT8.", "The callsign cannot be encoded in FT8.", "L’indicatif ne peut pas être codé en FT8.", "Das Rufzeichen lässt sich in FT8 nicht kodieren."],
    ["Solo se valida un informe completo y sin fallos.", "Only a complete report without failures can be validated.", "Seul un rapport complet et sans échec peut être validé.", "Nur ein vollständiger Bericht ohne Fehler kann bestätigt werden."],
    ["TX activada.", "TX enabled.", "Émission activée.", "Senden aktiviert."],
    ["TX desactivada.", "TX disabled.", "Émission désactivée.", "Senden deaktiviert."],
    ["Transmitiendo ahora", "Transmitting now", "En émission maintenant", "Sendet gerade"],
    ["Transmitir", "Transmit", "Émettre", "Senden"],
    ["Transmitir desde fuera (relé)", "Transmit from outside (relay)", "Émettre depuis l’extérieur (relais)", "Von außen senden (Relais)"],
    ["Potencia máxima permitida (W)", "Maximum allowed power (W)", "Puissance maximale autorisée (W)", "Maximal erlaubte Leistung (W)"],
    ["Bandas permitidas (ej.: 20m, 40m)", "Allowed bands (e.g. 20m, 40m)", "Bandes autorisées (ex. : 20m, 40m)", "Erlaubte Bänder (z. B. 20m, 40m)"],
    ["Para transmitir, todas las radios con acceso deben tener el rol Control RX.", "To transmit, every radio with access must have the RX control role.", "Pour émettre, toutes les radios avec accès doivent avoir le rôle de commande RX.", "Zum Senden muss jedes Funkgerät mit Zugriff die Rolle RX-Steuerung haben."],
    ["Esta versión no permite conceder reservas de grupo.", "This version cannot grant group reservations.", "Cette version ne permet pas d’accorder des réservations de groupe.", "Diese Version kann keine Gruppenreservierungen vergeben."],
    ["El permiso no es válido. Revisa las bandas y la potencia.", "The permission is not valid. Check the bands and the power.", "L’autorisation n’est pas valide. Vérifiez les bandes et la puissance.", "Die Berechtigung ist ungültig. Prüfe Bänder und Leistung."],
    ["Un permiso para transmitir necesita una potencia máxima (W) entre 0 y 10000.", "A permission to transmit needs a maximum power (W) between 0 and 10000.", "Une autorisation d’émettre nécessite une puissance maximale (W) entre 0 et 10000.", "Eine Sendeberechtigung braucht eine maximale Leistung (W) zwischen 0 und 10000."],
    ["La petición de transmisión no es válida.", "The transmission request is not valid.", "La demande d’émission n’est pas valide.", "Die Sendeanfrage ist ungültig."],
    ["Desbloquear", "Unlock", "Débloquer", "Entsperren"],
    ["Radio desbloqueada.", "Radio unlocked.", "Radio débloquée.", "Funkgerät entsperrt."],
    ["Recursos compartidos (antena, amplificador; separados por comas)", "Shared resources (antenna, amplifier; comma-separated)", "Ressources partagées (antenne, amplificateur ; séparées par des virgules)", "Gemeinsame Ressourcen (Antenne, Verstärker; durch Kommas getrennt)"],
    ["Radio aislada: no comparte nada con otras radios", "Isolated radio: shares nothing with other radios", "Radio isolée : ne partage rien avec les autres radios", "Isoliertes Funkgerät: teilt nichts mit anderen Funkgeräten"],
    ["Guardar recursos", "Save resources", "Enregistrer les ressources", "Ressourcen speichern"],
    ["Recursos guardados. La TX de las radios cuyo grupo ha cambiado queda desactivada: confírmala de nuevo.", "Resources saved. TX is disabled on radios whose group changed: confirm it again.", "Ressources enregistrées. L’émission est désactivée sur les radios dont le groupe a changé : confirmez-la à nouveau.", "Ressourcen gespeichert. Das Senden ist bei Funkgeräten mit geänderter Gruppe deaktiviert: bestätige es erneut."],
    ["Mantener la sesión", "Keep the session", "Maintenir la session", "Sitzung verlängern"],
    ["No se ha confirmado que la radio esté en recepción. Sigue bloqueada: comprueba que el PTT está apagado e inténtalo de nuevo.", "Reception was not confirmed. The radio stays locked: check that PTT is off and try again.", "La réception n’a pas été confirmée. La radio reste bloquée : vérifiez que le PTT est coupé et réessayez.", "Der Empfang wurde nicht bestätigt. Das Funkgerät bleibt gesperrt: Prüfe, dass PTT aus ist, und versuche es erneut."],
    ["No se pueden cambiar los recursos mientras el grupo transmite.", "Resources cannot be changed while the group is transmitting.", "Les ressources ne peuvent pas être modifiées pendant que le groupe émet.", "Die Ressourcen können nicht geändert werden, solange die Gruppe sendet."],
    ["Valor no válido. Los recursos usan letras minúsculas, cifras y guiones (hasta 32 caracteres, máximo 16).", "Invalid value. Resources use lowercase letters, digits and hyphens (up to 32 characters, at most 16).", "Valeur non valide. Les ressources utilisent des minuscules, chiffres et tirets (32 caractères max., 16 au plus).", "Ungültiger Wert. Ressourcen bestehen aus Kleinbuchstaben, Ziffern und Bindestrichen (bis 32 Zeichen, höchstens 16)."],
    ["Indica la potencia máxima de salida de la radio en vatios (mayor que 0 y hasta 10000).", "Enter the radio's maximum output power in watts (above 0 and up to 10000).", "Indiquez la puissance de sortie maximale de la radio en watts (supérieure à 0 et jusqu’à 10000).", "Gib die maximale Ausgangsleistung des Funkgeräts in Watt an (über 0 und bis 10000)."],
    ["La potencia indicada es menor que la máxima conocida de este modelo: indica la potencia máxima de la radio, no un límite (los límites se fijan por operador).", "The power entered is below this model's known maximum: enter the radio's maximum output, not a limit (limits are set per operator).", "La puissance indiquée est inférieure au maximum connu de ce modèle : indiquez la puissance maximale de la radio, pas une limite (les limites se fixent par opérateur).", "Die angegebene Leistung liegt unter dem bekannten Maximum dieses Modells: Gib die maximale Ausgangsleistung des Funkgeräts an, kein Limit (Limits werden pro Operator festgelegt)."],
    ["Para activar la TX hay que marcar las confirmaciones de límite de tiempo de TX y de accesos remotos.", "To enable TX, tick the confirmations for the TX time limit and for remote access.", "Pour activer l’émission, cochez les confirmations de limite de durée d’émission et d’accès distants.", "Zum Aktivieren des Sendens müssen die Bestätigungen für Sendezeitlimit und Fernzugriffe angekreuzt werden."],
    ["Esta radio comparte antena o amplificador: hay que confirmar el bloqueo físico.", "This radio shares an antenna or amplifier: the physical interlock must be confirmed.", "Cette radio partage une antenne ou un amplificateur : le verrouillage physique doit être confirmé.", "Dieses Funkgerät teilt sich Antenne oder Verstärker: Die physische Sperre muss bestätigt werden."],
    ["La radio no existe en esta estación.", "The radio does not exist in this station.", "La radio n’existe pas dans cette station.", "Das Funkgerät existiert in dieser Station nicht."],
  ["RadiCodex - Estaciones remotas guardadas", "RadiCodex - Saved remote stations", "RadiCodex - Stations distantes enregistrées", "RadiCodex - Gespeicherte Fernstationen"],
  ["Estaciones remotas guardadas", "Saved remote stations", "Stations distantes enregistrées", "Gespeicherte Fernstationen"],
  ["Este PC guarda una clave distinta para cada estación. En Windows la clave se protege con DPAPI para tu usuario; en Linux y macOS, en un archivo que solo puede leer tu usuario.", "This PC keeps a different key for each station. On Windows the key is protected with DPAPI for your user; on Linux and macOS, in a file only your user can read.", "Ce PC garde une clé différente pour chaque station. Sous Windows, la clé est protégée par DPAPI pour votre utilisateur ; sous Linux et macOS, dans un fichier que seul votre utilisateur peut lire.", "Dieser PC speichert für jede Station einen eigenen Schlüssel. Unter Windows wird er mit DPAPI für Ihren Benutzer geschützt, unter Linux und macOS in einer Datei, die nur Ihr Benutzer lesen kann."],
  ["La transmisión solo está disponible si el titular de la estación la ha activado en esa radio y te ha dado permiso de transmitir.", "Transmitting is only available if the station owner has enabled it on that radio and has given you permission to transmit.", "L’émission n’est disponible que si le titulaire de la station l’a activée sur cette radio et vous a donné l’autorisation d’émettre.", "Senden ist nur möglich, wenn der Stationsinhaber es für dieses Funkgerät aktiviert und dir die Sendeerlaubnis erteilt hat."],
  ["Añadir una estación", "Add a station", "Ajouter une station", "Station hinzufügen"],
  ["Pega el enlace de invitación que te ha dado el administrador de la estación. El enlace es secreto y caduca a los pocos minutos.", "Paste the invitation link the station administrator gave you. The link is secret and expires after a few minutes.", "Collez le lien d’invitation donné par l’administrateur de la station. Le lien est secret et expire après quelques minutes.", "Fügen Sie den Einladungslink ein, den Ihnen der Stationsadministrator gegeben hat. Der Link ist geheim und läuft nach wenigen Minuten ab."],
  ["Enlace de invitación", "Invitation link", "Lien d’invitation", "Einladungslink"],
  ["Nombre de este equipo (opcional)", "Name of this computer (optional)", "Nom de cet ordinateur (facultatif)", "Name dieses Computers (optional)"],
  ["Añadir", "Add", "Ajouter", "Hinzufügen"],
  ["Dile este número al administrador para que confirme el alta en su página:", "Tell this number to the administrator so they confirm the enrolment on their page:", "Donnez ce numéro à l’administrateur pour qu’il confirme l’inscription sur sa page :", "Nennen Sie diese Nummer dem Administrator, damit er die Anmeldung auf seiner Seite bestätigt:"],
  ["Estaciones", "Stations", "Stations", "Stationen"],
  ["Todavía no hay estaciones guardadas.", "There are no saved stations yet.", "Aucune station enregistrée pour l’instant.", "Noch keine gespeicherten Stationen."],
  ["El enlace no es válido. Pide uno nuevo al administrador.", "The link is not valid. Ask the administrator for a new one.", "Le lien n’est pas valide. Demandez-en un nouveau à l’administrateur.", "Der Link ist ungültig. Bitten Sie den Administrator um einen neuen."],
  ["La clave de la estación no coincide con la guardada. No se ha enviado nada.", "The station's key does not match the saved one. Nothing was sent.", "La clé de la station ne correspond pas à celle enregistrée. Rien n’a été envoyé.", "Der Schlüssel der Station stimmt nicht mit dem gespeicherten überein. Es wurde nichts gesendet."],
  ["No se puede conectar con la estación. Si estás fuera de su red local, la estación necesita un relé: el titular lo configura en el panel y después hay que abrirla una vez desde su red.", "Cannot connect to the station. If you are outside its local network, the station needs a relay: the owner sets it up in the panel, then open it once from its network.", "Impossible de se connecter à la station. Hors de son réseau local, la station a besoin d’un relais : le titulaire le configure dans le panneau, puis il faut l’ouvrir une fois depuis son réseau.", "Keine Verbindung zur Station möglich. Außerhalb ihres lokalen Netzes braucht die Station ein Relay: Der Inhaber richtet es im Panel ein, danach muss man sie einmal in ihrem Netz öffnen."],
  ["No se puede conectar con la estación.", "Cannot connect to the station.", "Impossible de se connecter à la station.", "Keine Verbindung zur Station möglich."],
  ["La estación ha rechazado la invitación. Puede haber caducado.", "The station refused the invitation. It may have expired.", "La station a refusé l’invitation. Elle a peut-être expiré.", "Die Station hat die Einladung abgelehnt. Sie ist vielleicht abgelaufen."],
  ["La estación no ha demostrado conocer la invitación. El alta se ha cancelado.", "The station did not prove it knows the invitation. The enrolment was cancelled.", "La station n’a pas prouvé qu’elle connaît l’invitation. L’inscription a été annulée.", "Die Station hat nicht nachgewiesen, dass sie die Einladung kennt. Die Anmeldung wurde abgebrochen."],
  ["Esta estación ya está guardada.", "This station is already saved.", "Cette station est déjà enregistrée.", "Diese Station ist bereits gespeichert."],
  ["La dirección no es válida. Usa una dirección de red local o un nombre .local.", "The address is not valid. Use a local network address or a .local name.", "L’adresse n’est pas valide. Utilisez une adresse du réseau local ou un nom .local.", "Die Adresse ist ungültig. Verwenden Sie eine lokale Netzwerkadresse oder einen .local-Namen."],
  ["No se ha podido abrir la sesión con la estación.", "Could not open the session with the station.", "Impossible d’ouvrir la session avec la station.", "Die Sitzung mit der Station konnte nicht geöffnet werden."],
  ["La estación todavía no está activa.", "The station is not active yet.", "La station n’est pas encore active.", "Die Station ist noch nicht aktiv."],
  ["esperando confirmación", "waiting for confirmation", "en attente de confirmation", "wartet auf Bestätigung"],
  ["activa", "active", "active", "aktiv"],
  ["rechazada", "refused", "refusée", "abgelehnt"],
  ["caducada", "expired", "expirée", "abgelaufen"],
  ["dañada", "damaged", "endommagée", "beschädigt"],
  ["Abrir", "Open", "Ouvrir", "Öffnen"],
  ["Dirección", "Address", "Adresse", "Adresse"],
  ["Puerto", "Port", "Port", "Port"],
  ["Guardar dirección", "Save address", "Enregistrer l’adresse", "Adresse speichern"],
  ["Dirección guardada. La clave de la estación se sigue comprobando.", "Address saved. The station's key is still checked.", "Adresse enregistrée. La clé de la station est toujours vérifiée.", "Adresse gespeichert. Der Schlüssel der Station wird weiterhin geprüft."],
  ["Estación eliminada de este PC.", "Station removed from this PC.", "Station supprimée de ce PC.", "Station von diesem PC entfernt."],
  ["Alta confirmada. Ya puedes abrir la estación.", "Enrolment confirmed. You can open the station now.", "Inscription confirmée. Vous pouvez ouvrir la station.", "Anmeldung bestätigt. Sie können die Station jetzt öffnen."],
  ["El alta no se ha completado.", "The enrolment was not completed.", "L’inscription n’a pas abouti.", "Die Anmeldung wurde nicht abgeschlossen."],
  ["Estacion remota", "Remote station", "Station distante", "Remote-Station"],
    ["Funciones remotas de esta radio", "Remote features of this radio", "Fonctions distantes de cette radio", "Fernfunktionen dieses Funkgeräts"],
    ["Frecuencia y modo", "Frequency and mode", "Fréquence et mode", "Frequenz und Betriebsart"],
    ["VFO / split", "VFO / split", "VFO / split", "VFO / Split"],
    ["PTT (explicito, con limite de tiempo)", "PTT (explicit, time-limited)", "PTT (explicite, durée limitée)", "PTT (explizit, zeitbegrenzt)"],
    ["S-metro", "S-meter", "S-mètre", "S-Meter"],
    ["Medidores TX (PO / ROE / ALC)", "TX meters (PO / SWR / ALC)", "Mesures TX (PO / ROS / ALC)", "TX-Messwerte (PO / SWR / ALC)"],
    ["Tune (portadora explicita)", "Tune (explicit carrier)", "Tune (porteuse explicite)", "Tune (explizite Trägerabstrahlung)"],
    ["Audio RX", "RX audio", "Audio RX", "RX-Audio"],
    ["Audio TX", "TX audio", "Audio TX", "TX-Audio"],
    ["Cascada de audio", "Audio waterfall", "Cascade audio", "Audio-Wasserfall"],
    ["Sintonizador y amplificador", "Tuner and amplifier", "Coupleur et amplificateur", "Tuner und Verstärker"],
    ["Ajustes remotos", "Remote settings", "Réglages distants", "Fernsteuer-Einstellungen"],
    ["disponible", "available", "disponible", "verfügbar"],
    ["parcial", "partial", "partiel", "teilweise"],
    ["no aplica", "not applicable", "sans objet", "nicht zutreffend"],
    ["Estación remota (host/agente Python)", "Remote station (Python host/agent)", "Station distante (hôte/agent Python)", "Remote-Station (Python-Host/-Agent)"],
    ["Radio y agente", "Radio and agent", "Radio et agent", "Funkgerät und Agent"],
    ["Conecta la radio por USB al agente de la estacion; configura el modelo y el puerto CAT correcto.", "Connect the radio by USB to the station agent; configure the model and the correct CAT port.", "Connectez la radio par USB à l’agent de station ; configurez le modèle et le bon port CAT.", "Funkgerät per USB mit dem Stationsagenten verbinden; Modell und richtigen CAT-Port konfigurieren."],
    ["Host HTTPS", "HTTPS host", "Hôte HTTPS", "HTTPS-Host"],
    ["Usa el host HTTPS para autenticarte; esta pagina solo prepara la direccion.", "Authenticate on your HTTPS host; this page only prepares the address.", "Authentifiez-vous sur votre hôte HTTPS ; cette page prépare seulement l’adresse.", "Am HTTPS-Host anmelden; diese Seite bereitet nur die Adresse vor."],
    ["Operacion protegida", "Protected operation", "Utilisation protégée", "Geschützter Betrieb"],
    ["Comprueba RX y los limites locales antes de transmitir. La demostracion no es una radio real.", "Confirm RX and local limits before transmitting. The demonstration is not a real radio.", "Confirmez RX et les limites locales avant d’émettre. La démonstration n’est pas une radio réelle.", "Vor dem Senden RX und lokale Grenzen prüfen. Die Demo ist kein echtes Funkgerät."],
    ["Conectar con tu host", "Connect to your host", "Connexion à votre hôte", "Mit deinem Host verbinden"],
    ["URL HTTPS del host de estacion", "Station host HTTPS URL", "URL HTTPS de l’hôte de station", "HTTPS-URL des Stationshosts"],
    ["Preparar conexion HTTPS", "Prepare HTTPS connection", "Préparer la connexion HTTPS", "HTTPS-Verbindung vorbereiten"],
    ["Abrir cliente de estacion", "Open station client", "Ouvrir le client de station", "Stationsclient öffnen"],
    ["Direccion preparada; inicia sesion solo en tu host HTTPS.", "Address prepared; sign in only on your HTTPS host.", "Adresse préparée ; connectez-vous uniquement à votre hôte HTTPS.", "Adresse vorbereitet; nur am eigenen HTTPS-Host anmelden."],
    ["Introduce una URL HTTPS del host sin credenciales, ruta ni parametros.", "Enter a host HTTPS URL without credentials, path or parameters.", "Saisissez une URL HTTPS d’hôte sans identifiants, chemin ni paramètres.", "HTTPS-Host-URL ohne Zugangsdaten, Pfad oder Parameter eingeben."],
    ["Agente y clientes integrados", "Integrated agent and clients", "Agent et clients intégrés", "Integrierter Agent und Clients"],
    ["Radio USB conectada al agente, host HTTPS y cliente HTML5. No abre USB ni activa TX desde esta pagina.", "USB radio connected to the agent, HTTPS host and HTML5 client. This page opens no USB and starts no TX.", "Radio USB connectée à l’agent, hôte HTTPS et client HTML5. Cette page n’ouvre pas l’USB et ne démarre aucune émission.", "USB-Funkgerät am Agenten, HTTPS-Host und HTML5-Client. Diese Seite öffnet kein USB und startet kein TX."],
    ["El token se introduce solo en el host; no se guarda ni se transmite desde esta pagina. Los editores y firmware locales siguen separados del acceso remoto.", "Enter the token only on your host; this page neither stores nor transmits it. Local editors and firmware remain separate from remote access.", "Saisissez le jeton uniquement sur votre hôte ; cette page ne le stocke ni ne l’envoie. Les éditeurs et firmwares locaux restent séparés de l’accès distant.", "Token nur am Host eingeben; diese Seite speichert oder überträgt es nicht. Lokale Editoren und Firmware bleiben vom Fernzugriff getrennt."],
    ["El modulo remote-station incluye host, agentes Windows/Linux/macOS/Raspberry Pi, cliente Android/tablet y proyecto iPhone/iPad. Ayuda y configuracion ES/EN/FR/PT en el cliente del host.", "The remote-station module includes a host, Windows/Linux/macOS/Raspberry Pi agents, Android/tablet client and iPhone/iPad project. ES/EN/FR/PT help and configuration are in the host client.", "Le module remote-station comprend hôte, agents Windows/Linux/macOS/Raspberry Pi, client Android/tablette et projet iPhone/iPad. Aide et configuration ES/EN/FR/PT dans le client de l’hôte.", "Das Modul remote-station umfasst Host, Windows/Linux/macOS/Raspberry-Pi-Agenten, Android/Tablet-Client und iPhone/iPad-Projekt. ES/EN/FR/PT-Hilfe und Konfiguration im Host-Client."],
    ["CAT, audio RX/TX, PTT, rotor, potencia y acoplador dependen del modelo, los opt-ins locales y sus limites. Hardware sin validar; CW activo, WSJT-X activo y scope nativo FTX-1 siguen pendientes.", "CAT, RX/TX audio, PTT, rotor, power and tuner depend on the model, local opt-ins and limits. Hardware unvalidated; active CW, active WSJT-X and native FTX-1 scope remain pending.", "CAT, audio RX/TX, PTT, rotor, puissance et accord dépendent du modèle, des activations locales et limites. Matériel non validé ; CW actif, WSJT-X actif et scope natif FTX-1 restent en attente.", "CAT, RX/TX-Audio, PTT, Rotor, Leistung und Tuner hängen von Modell, lokaler Freigabe und Grenzen ab. Hardware ungeprüft; aktives CW, aktives WSJT-X und nativer FTX-1-Scope bleiben offen."],
    ["Activa JavaScript para preparar la conexion HTTPS a tu estacion.", "Enable JavaScript to prepare the HTTPS connection to your station.", "Activez JavaScript pour préparer la connexion HTTPS à votre station.", "JavaScript aktivieren, um die HTTPS-Verbindung zur Station vorzubereiten."],
    ["TK-11 sin conexion.", "TK-11 not connected.", "TK-11 non connecté.", "TK-11 nicht verbunden."],
    ["TK-11 (Quansheng)", "TK-11 (Quansheng)", "TK-11 (Quansheng)", "TK-11 (Quansheng)"],
    ["Sin flasheo de firmware para el TK-11: no existe un protocolo de actualizacion publico y el riesgo de dejar la radio inservible es alto. Este panel solo lee y escribe ajustes, canales y copia de memoria.", "No firmware flashing for the TK-11: there is no public update protocol and the risk of bricking the radio is high. This panel only reads and writes settings, channels and memory backups.", "Pas de flash de firmware pour le TK-11 : il n’existe aucun protocole de mise à jour public et le risque de rendre la radio inutilisable est élevé. Ce panneau lit et écrit uniquement réglages, canaux et sauvegarde mémoire.", "Kein Firmware-Flashen für das TK-11: Es gibt kein öffentliches Update-Protokoll, und das Risiko, das Funkgerät unbrauchbar zu machen, ist hoch. Dieses Panel liest und schreibt nur Einstellungen, Kanäle und Speichersicherungen."],
    ["Solo se escribe en zonas confirmadas por el driver CHIRP; la calibracion y las zonas desconocidas nunca se modifican. Toda escritura exige antes una copia completa verificada con dos lecturas identicas.", "Writes only go to areas confirmed by the CHIRP driver; calibration and unknown areas are never modified. Every write first requires a full backup verified with two identical reads.", "L’écriture ne concerne que des zones confirmées par le pilote CHIRP ; l’étalonnage et les zones inconnues ne sont jamais modifiés. Toute écriture exige d’abord une sauvegarde complète vérifiée par deux lectures identiques.", "Geschrieben wird nur in vom CHIRP-Treiber bestätigten Bereichen; Kalibrierung und unbekannte Bereiche werden nie verändert. Jeder Schreibvorgang verlangt zuvor eine vollständige Sicherung, die mit zwei identischen Lesevorgängen geprüft wurde."],
    ["Firmware de la radio:", "Radio firmware:", "Firmware de la radio :", "Firmware des Funkgeräts:"],
    ["Conectar TK-11 y crear respaldo", "Connect TK-11 and create backup", "Connecter le TK-11 et créer la sauvegarde", "TK-11 verbinden und Sicherung erstellen"],
    ["Desconectar TK-11", "Disconnect TK-11", "Déconnecter le TK-11", "TK-11 trennen"],
    ["Releer ajustes y canales", "Re-read settings and channels", "Relire réglages et canaux", "Einstellungen und Kanäle neu lesen"],
    ["Descargar memoria leida", "Download memory read", "Télécharger la mémoire lue", "Gelesenen Speicher herunterladen"],
    ["Restaurar copia de memoria", "Restore memory backup", "Restaurer la sauvegarde mémoire", "Speichersicherung wiederherstellen"],
    ["Escribir ajustes", "Write settings", "Écrire les réglages", "Einstellungen schreiben"],
    ["Ajustes", "Settings", "Réglages", "Einstellungen"],
    ["Canales (999)", "Channels (999)", "Canaux (999)", "Kanäle (999)"],
    ["Importar plantilla de pais", "Import country template", "Importer un modèle de pays", "Länder-Vorlage importieren"],
    ["Exportar canales (CSV)", "Export channels (CSV)", "Exporter les canaux (CSV)", "Kanäle exportieren (CSV)"],
    ["Exportar CSV TK-11 Manager", "Export TK-11 Manager CSV", "Exporter le CSV TK-11 Manager", "TK-11-Manager-CSV exportieren"],
    ["Importar CSV (TK-11 o CHIRP)", "Import CSV (TK-11 or CHIRP)", "Importer un CSV (TK-11 ou CHIRP)", "CSV importieren (TK-11 oder CHIRP)"],
    ["Leyendo el CSV", "Reading the CSV", "Lecture du CSV", "CSV wird gelesen"],
    ["{0} canales importados del CSV; {1} filas omitidas. La radio no se modifica hasta pulsar Escribir canales.", "{0} channels imported from the CSV; {1} rows skipped. The radio is not modified until you press Write channels.", "{0} canaux importés du CSV ; {1} lignes ignorées. La radio n’est pas modifiée tant que vous n’appuyez pas sur Écrire les canaux.", "{0} Kanäle aus der CSV importiert; {1} Zeilen übersprungen. Das Funkgerät wird erst durch Kanäle schreiben verändert."],
    ["Escribir canales", "Write channels", "Écrire les canaux", "Kanäle schreiben"],
    ["Comparando las copias", "Comparing the backups", "Comparaison des sauvegardes", "Sicherungen werden verglichen"],
    ["Comparar dos copias", "Compare two backups", "Comparer deux sauvegardes", "Zwei Sicherungen vergleichen"],
    ["Selecciona exactamente dos copias .bin completas del TK-11.", "Select exactly two complete TK-11 .bin backups.", "Sélectionnez exactement deux sauvegardes .bin complètes du TK-11.", "Wähle genau zwei vollständige TK-11-.bin-Sicherungen aus."],
    ["{0} zonas distintas entre las dos copias. Solo lectura: la radio no se toca.", "{0} differing areas between the two backups. Read-only: the radio is not touched.", "{0} zones différentes entre les deux sauvegardes. Lecture seule : la radio n’est pas touchée.", "{0} unterschiedliche Bereiche zwischen den beiden Sicherungen. Nur Lesen: Das Funkgerät wird nicht berührt."],
    ["Ver memoria en hexadecimal", "View memory as hex", "Afficher la mémoire en hexadécimal", "Speicher als Hex anzeigen"],
    ["Desplazamiento MHz", "Offset MHz", "Décalage MHz", "Ablage MHz"],
    ["Direccion", "Direction", "Direction", "Richtung"],
    ["Potencia", "Power", "Puissance", "Leistung"],
    ["Selecciona un pais", "Select a country", "Sélectionnez un pays", "Land auswählen"],
    ["Web Serial a 38400 baudios. Se gestiona en el panel TK-11 de Herramientas: ajustes, canales y copia de memoria. Sin firmware.", "Web Serial at 38400 baud. Managed in the TK-11 panel under Tools: settings, channels and memory backup. No firmware.", "Web Serial à 38400 bauds. Géré dans le panneau TK-11 des Outils : réglages, canaux et sauvegarde mémoire. Sans firmware.", "Web Serial mit 38400 Baud. Wird im TK-11-Panel unter Werkzeuge verwaltet: Einstellungen, Kanäle und Speichersicherung. Keine Firmware."],
    ["Pais de la plantilla", "Template country", "Pays du modèle", "Land der Vorlage"],
    ["Desplazamiento hexadecimal", "Hexadecimal offset", "Décalage hexadécimal", "Hexadezimale Adresse"],
    ["Conectando con el TK-11 y creando la copia completa (varios minutos)", "Connecting to the TK-11 and creating the full backup (several minutes)", "Connexion au TK-11 et création de la sauvegarde complète (plusieurs minutes)", "Verbinde mit dem TK-11 und erstelle die vollständige Sicherung (mehrere Minuten)"],
    ["Copia verificada y descargada. Escritura habilitada en esta sesion.", "Backup verified and downloaded. Writing enabled for this session.", "Sauvegarde vérifiée et téléchargée. Écriture activée pour cette session.", "Sicherung geprüft und heruntergeladen. Schreiben für diese Sitzung freigegeben."],
    ["Leyendo el TK-11", "Reading the TK-11", "Lecture du TK-11", "TK-11 wird gelesen"],
    ["Lectura completada.", "Read completed.", "Lecture terminée.", "Lesen abgeschlossen."],
    ["Escribiendo ajustes", "Writing settings", "Écriture des réglages", "Einstellungen werden geschrieben"],
    ["No hay cambios en los ajustes.", "There are no changes in the settings.", "Aucun changement dans les réglages.", "Keine Änderungen an den Einstellungen."],
    ["Ajustes escritos y verificados.", "Settings written and verified.", "Réglages écrits et vérifiés.", "Einstellungen geschrieben und geprüft."],
    ["Escribiendo canales", "Writing channels", "Écriture des canaux", "Kanäle werden geschrieben"],
    ["Canales escritos y verificados.", "Channels written and verified.", "Canaux écrits et vérifiés.", "Kanäle geschrieben und geprüft."],
    ["Restaurando la copia de memoria", "Restoring the memory backup", "Restauration de la sauvegarde mémoire", "Speichersicherung wird wiederhergestellt"],
    ["Copia restaurada y verificada. La calibracion y las zonas desconocidas no se tocan.", "Backup restored and verified. Calibration and unknown areas are not touched.", "Sauvegarde restaurée et vérifiée. L’étalonnage et les zones inconnues ne sont pas touchés.", "Sicherung wiederhergestellt und geprüft. Kalibrierung und unbekannte Bereiche bleiben unberührt."],
    ["La radio ya coincide con la copia.", "The radio already matches the backup.", "La radio correspond déjà à la sauvegarde.", "Das Funkgerät stimmt bereits mit der Sicherung überein."],
    ["Cargando plantilla", "Loading template", "Chargement du modèle", "Vorlage wird geladen"],
    ["Plantilla cargada en la tabla. La radio no se modifica hasta pulsar Escribir canales.", "Template loaded into the table. The radio is not modified until you press Write channels.", "Modèle chargé dans le tableau. La radio n’est pas modifiée tant que vous n’appuyez pas sur Écrire les canaux.", "Vorlage in die Tabelle geladen. Das Funkgerät wird erst durch Kanäle schreiben verändert."],
    ["Desconectando", "Disconnecting", "Déconnexion", "Verbindung wird getrennt"],
    ["Tiempo maximo de TX (min)", "Maximum TX time (min)", "Durée maximale d’émission (min)", "Maximale Sendedauer (min)"],
    ["Bloqueo de teclado", "Keypad lock", "Verrouillage du clavier", "Tastensperre"],
    ["Ganancia de microfono", "Microphone gain", "Gain du microphone", "Mikrofonverstärkung"],
    ["Retroiluminacion (s)", "Backlight (s)", "Rétroéclairage (s)", "Hintergrundbeleuchtung (s)"],
    ["Tecla lateral 1, pulsacion corta", "Side key 1, short press", "Touche latérale 1, appui court", "Seitentaste 1, kurzer Druck"],
    ["Tecla lateral 1, pulsacion larga", "Side key 1, long press", "Touche latérale 1, appui long", "Seitentaste 1, langer Druck"],
    ["Tecla lateral 2, pulsacion corta", "Side key 2, short press", "Touche latérale 2, appui court", "Seitentaste 2, kurzer Druck"],
    ["Tecla lateral 2, pulsacion larga", "Side key 2, long press", "Touche latérale 2, appui long", "Seitentaste 2, langer Druck"],
    ["Modo de escaneo", "Scan mode", "Mode de balayage", "Suchlaufmodus"],
    ["Modo de alarma", "Alarm mode", "Mode d’alarme", "Alarmmodus"],
    ["Tono de fin de TX", "End-of-TX tone", "Tonalité de fin d’émission", "Sendeende-Ton"],
    ["Cola de repetidor (ms)", "Repeater tail (ms)", "Queue de relais (ms)", "Relais-Nachlauf (ms)"],
    ["Volumen canal A", "Channel A volume", "Volume canal A", "Lautstärke Kanal A"],
    ["Volumen canal B", "Channel B volume", "Volume canal B", "Lautstärke Kanal B"],
    ["Brillo de pantalla", "Screen brightness", "Luminosité de l’écran", "Displayhelligkeit"],
    ["Respuesta DTMF", "DTMF response", "Réponse DTMF", "DTMF-Antwort"],
    ["Tiempo de busqueda de tono", "Tone search time", "Durée de recherche de tonalité", "Tonsuchzeit"],
    ["Umbral de busqueda de tono", "Tone search threshold", "Seuil de recherche de tonalité", "Tonsuch-Schwelle"],
    ["Tono CW (Hz)", "CW pitch (Hz)", "Tonalité CW (Hz)", "CW-Tonhöhe (Hz)"],
    ["Reinicio DTMF (s)", "DTMF reset (s)", "Réinitialisation DTMF (s)", "DTMF-Rücksetzung (s)"],
    ["Texto de bienvenida, linea 1", "Welcome text, line 1", "Texte d’accueil, ligne 1", "Begrüßungstext, Zeile 1"],
    ["Texto de bienvenida, linea 2", "Welcome text, line 2", "Texte d’accueil, ligne 2", "Begrüßungstext, Zeile 2"],
    ["Nombre del equipo", "Device name", "Nom de l’appareil", "Gerätename"],
    ["Canal activo A/B", "Active channel A/B", "Canal actif A/B", "Aktiver Kanal A/B"],
    ["Squelch NOAA", "NOAA squelch", "Squelch NOAA", "NOAA-Squelch"],
    ["VOX activado", "VOX enabled", "VOX activé", "VOX aktiv"],
    ["Nivel VOX", "VOX level", "Niveau VOX", "VOX-Pegel"],
    ["Ahorro de energia", "Power saving", "Économie d’énergie", "Energiesparen"],
    ["Doble escucha", "Dual watch", "Double veille", "Doppelempfang"],
    ["Canal de llamada", "Call channel", "Canal d’appel", "Anrufkanal"],
    ["Pitido de teclas", "Key beep", "Bip des touches", "Tastenton"],
    ["Bloqueo automatico", "Auto lock", "Verrouillage automatique", "Automatische Sperre"],
    ["Pantalla de arranque", "Boot screen", "Écran de démarrage", "Startbildschirm"],
    ["CHIRP y firmware v6.1.0:", "CHIRP and v6.1.0 firmware:", "CHIRP et firmware v6.1.0 :", "CHIRP und Firmware v6.1.0:"],
    ["descarga el", "download the", "téléchargez le", "Lade den"],
    ["controlador F4HWN v6.1.0", "F4HWN v6.1.0 driver", "pilote F4HWN v6.1.0", "F4HWN-v6.1.0-Treiber herunter"],
    ["y cargalo mediante Archivo > Cargar modulo. Selecciona Quansheng / UV-K1 & UV-K5 V3 (F4HWN), no UV-K5 generico, y descarga de nuevo desde la radio.", "and load it through File > Load module. Select Quansheng / UV-K1 & UV-K5 V3 (F4HWN), not the generic UV-K5, and download from the radio again.", "et chargez-le via Fichier > Charger un module. Sélectionnez Quansheng / UV-K1 & UV-K5 V3 (F4HWN), pas le modèle UV-K5 générique, et téléchargez à nouveau depuis la radio.", "und lade ihn über Datei > Modul laden. Wähle Quansheng / UV-K1 & UV-K5 V3 (F4HWN) statt des generischen UV-K5 und lies das Funkgerät erneut aus."],
    ["Instrucciones y recuperacion de canales", "Instructions and channel recovery", "Instructions et récupération des canaux", "Anleitung und Kanalwiederherstellung"],
    ["origen y SHA-256", "source and SHA-256", "source et SHA-256", "Quelle und SHA-256"],
    ["Una imagen marcada como firmware no soportado sigue siendo de solo lectura: cambiar de firmware o de modelo no convierte ese archivo. Conserva el respaldo y migra sus canales por CSV a la descarga nueva. Antes de escribir, respalda la configuracion y la calibracion; no cargues imagenes de otros modelos.", "An image marked as unsupported firmware remains read-only: changing firmware or model does not convert that file. Keep the backup and migrate its channels via CSV into the fresh download. Back up configuration and calibration before writing; do not upload images from other models.", "Une image marquée comme firmware non pris en charge reste en lecture seule : changer de firmware ou de modèle ne convertit pas ce fichier. Conservez la sauvegarde et migrez ses canaux par CSV vers le nouveau téléchargement. Sauvegardez configuration et étalonnage avant toute écriture ; ne chargez pas d'images d'autres modèles.", "Ein als nicht unterstützte Firmware markiertes Abbild bleibt schreibgeschützt: Ein Firmware- oder Modellwechsel konvertiert die Datei nicht. Bewahre die Sicherung auf und übertrage ihre Kanäle per CSV in das frisch ausgelesene Abbild. Sichere vor dem Schreiben Konfiguration und Kalibrierung; lade keine Abbilder anderer Modelle hoch."],
    ["España", "Spain", "Espagne", "Spanien"],
    ["Estados Unidos", "United States", "États-Unis", "Vereinigte Staaten"],
    ["Alemania", "Germany", "Allemagne", "Deutschland"],
    ["Francia", "France", "France", "Frankreich"],
    ["Hungría", "Hungary", "Hongrie", "Ungarn"],
    ["Italia", "Italy", "Italie", "Italien"],
    ["{0} canales anadidos; {1} duplicados omitidos. La radio no se modifica.", "{0} channels added; {1} duplicates skipped. The radio is unchanged.", "{0} canaux ajoutés ; {1} doublons ignorés. Le talkie reste inchangé.", "{0} Kanäle hinzugefügt; {1} Duplikate übersprungen. Das Funkgerät bleibt unverändert."],
    ["Fuentes y herramientas avanzadas", "Advanced sources and tools", "Sources et outils avancés", "Erweiterte Quellen und Werkzeuge"],
    ["1. Leer el walkie", "1. Read the radio", "1. Lire le talkie", "1. Funkgerät auslesen"],
    ["2. Elegir plantilla", "2. Choose a template", "2. Choisir un modèle", "2. Vorlage auswählen"],
    ["3. Revisar y guardar", "3. Review and save", "3. Vérifier et enregistrer", "3. Prüfen und speichern"],
    ["1. Leer el walkie · 2. Elegir plantilla · 3. Revisar y guardar", "1. Read the radio · 2. Choose a template · 3. Review and save", "1. Lire le talkie · 2. Choisir un modèle · 3. Vérifier et enregistrer", "1. Funkgerät auslesen · 2. Vorlage auswählen · 3. Prüfen und speichern"],
    ["Compatibilidad y seguridad", "Compatibility and safety", "Compatibilité et sécurité", "Kompatibilität und Sicherheit"],
    ["Copias y abrir archivo local", "Backups and opening local files", "Sauvegardes et ouverture de fichiers locaux", "Sicherungen und lokale Dateien öffnen"],
    ["Seleccion y listas de escaneo", "Selection and scan lists", "Sélection et listes de balayage", "Auswahl und Scanlisten"],
    ["Ayuda para ordenar y copiar", "Reordering and copying help", "Aide au classement et à la copie", "Hilfe zum Sortieren und Kopieren"],
    ["Importacion avanzada y arrastrar", "Advanced import and drag-and-drop", "Import avancé et glisser-déposer", "Erweiterter Import und Ziehen"],
    ["Mas acciones", "More actions", "Autres actions", "Weitere Aktionen"],
    ["Lee el walkie o abre una copia. Anadir y editar cambia solo el archivo local; Escribir requiere respaldo completo.", "Read the radio or open a backup. Adding and editing only changes the local file; writing requires a complete backup.", "Lisez le talkie ou ouvrez une sauvegarde. L'ajout et la modification ne changent que le fichier local ; l'écriture exige une sauvegarde complète.", "Funkgerät auslesen oder Sicherung öffnen. Hinzufügen und Bearbeiten ändern nur die lokale Datei; Schreiben erfordert eine vollständige Sicherung."],
    ["Guardar descarga el archivo editado. Solo Escribir y releer modifica la radio.", "Save downloads the edited file. Only Write and reread changes the radio.", "Enregistrer télécharge le fichier modifié. Seul Écrire et relire modifie le talkie.", "Speichern lädt die bearbeitete Datei herunter. Nur Schreiben und erneut lesen ändert das Funkgerät."],
    ["Elige pais y zona, revisa la seleccion y anadela al archivo local. La radio no se modifica.", "Choose a country and region, review the selection and add it to the local file. The radio is unchanged.", "Choisissez le pays et la région, vérifiez la sélection et ajoutez-la au fichier local. Le talkie reste inchangé.", "Land und Region wählen, Auswahl prüfen und zur lokalen Datei hinzufügen. Das Funkgerät bleibt unverändert."],
    ["Pais", "Country", "Pays", "Land"],
    ["Region / estado", "Region / state", "Région / État", "Region / Bundesstaat"],
    ["Todas las regiones", "All regions", "Toutes les régions", "Alle Regionen"],
    ["Buscar indicativo o localidad", "Search callsign or location", "Rechercher un indicatif ou une localité", "Rufzeichen oder Ort suchen"],
    ["Anadir PMR446 (16 canales solo RX)", "Add PMR446 (16 RX-only channels)", "Ajouter PMR446 (16 canaux RX uniquement)", "PMR446 hinzufügen (16 reine RX-Kanäle)"],
    ["Anadir memorias de satelites FM (solo RX)", "Add FM satellite memories (RX only)", "Ajouter des mémoires satellites FM (RX uniquement)", "FM-Satellitenspeicher hinzufügen (nur RX)"],
    ["PMR446 no autoriza transmitir con un walkie de radioaficionado. Las memorias SAT no contienen horarios ni seguimiento Doppler. Los aeropuertos son frecuencias publicadas, no para navegacion.", "PMR446 does not authorize transmitting with an amateur radio. SAT memories contain neither schedules nor Doppler tracking. Airports are published frequencies, not for navigation.", "PMR446 n'autorise pas l'émission avec un talkie radioamateur. Les mémoires SAT ne contiennent ni horaires ni suivi Doppler. Les aéroports sont des fréquences publiées, pas pour la navigation.", "PMR446 erlaubt kein Senden mit einem Amateurfunkgerät. SAT-Speicher enthalten weder Zeitpläne noch Doppler-Nachführung. Flughäfen sind veröffentlichte Frequenzen, nicht für die Navigation."],
    ["Modelo de destino", "Target model", "Modèle cible", "Zielmodell"],
    ["Anadir aeropuertos (AM solo RX, 118-136.975 MHz)", "Add airports (AM RX only, 118-136.975 MHz)", "Ajouter les aéroports (AM RX uniquement, 118-136,975 MHz)", "Flughäfen hinzufügen (AM nur RX, 118-136,975 MHz)"],
    ["Descargar seleccion para el modelo", "Download selection for the model", "Télécharger la sélection pour le modèle", "Auswahl für das Modell herunterladen"],
    ["Seleccionar resultados (max. 1024)", "Select results (max. 1024)", "Sélectionner les résultats (max. 1024)", "Ergebnisse auswählen (max. 1024)"],
    ["Quitar seleccion", "Clear selection", "Effacer la sélection", "Auswahl aufheben"],
    ["Localidad", "Location", "Localité", "Ort"],
    ["Anterior", "Previous", "Précédent", "Zurück"],
    ["Siguiente", "Next", "Suivant", "Weiter"],
    ["Anadir seleccion al archivo local", "Add selection to local file", "Ajouter la sélection au fichier local", "Auswahl zur lokalen Datei hinzufügen"],
    ["Descargar seleccion CSV", "Download selection as CSV", "Télécharger la sélection CSV", "Auswahl als CSV herunterladen"],
    ["Pases del mes por zona", "Monthly passes by area", "Passages du mois par zone", "Monatliche Überflüge nach Gebiet"],
    ["Ciudad / punto de referencia", "City / reference location", "Ville / point de référence", "Stadt / Referenzpunkt"],
    ["Ver pases de referencia", "Show reference passes", "Afficher les passages de référence", "Referenzüberflüge anzeigen"],
    ["Descargar pases JSON", "Download passes as JSON", "Télécharger les passages JSON", "Überflüge als JSON herunterladen"],
    ["Recalcular para mi posicion", "Recalculate for my location", "Recalculer pour ma position", "Für meinen Standort neu berechnen"],
    ["Recalcular mes (solo prevision)", "Recalculate month (forecast only)", "Recalculer le mois (prévision uniquement)", "Monat neu berechnen (nur Prognose)"],
    ["Calcular 7 dias para mi posicion", "Calculate 7 days for my location", "Calculer 7 jours pour ma position", "7 Tage für meinen Standort berechnen"],
    ["Cargar pases en la radio (SAT)", "Load passes into the radio (SAT)", "Charger les passages dans la radio (SAT)", "Überflüge ins Funkgerät laden (SAT)"],
    ["Satelite", "Satellite", "Satellite", "Satellit"],
    ["Provisional", "Tentative", "Provisoire", "Vorläufig"],
    ["Prevision orientativa, no operativa. Solo dias restantes del mes UTC. Mas de 7 dias desde el TLE: provisional. Recalcula con tu posicion y TLE reciente antes de usar.", "Planning forecast, not operational. Remaining days of the UTC month only. Beyond 7 days from the TLE: tentative. Recalculate with your location and fresh TLE before use.", "Prévision indicative, non opérationnelle. Jours restants du mois UTC uniquement. Au-delà de 7 jours depuis le TLE : provisoire. Recalculez avec votre position et un TLE récent avant utilisation.", "Unverbindliche, nicht operative Prognose. Nur verbleibende Tage des UTC-Monats. Mehr als 7 Tage nach TLE: vorläufig. Vor Nutzung mit eigenem Standort und aktuellem TLE neu berechnen."],
    ["Cargando plantilla...", "Loading template...", "Chargement du modèle...", "Vorlage wird geladen..."],
    ["{0} ajustes · {1} editables", "{0} settings · {1} editable", "{0} réglages · {1} modifiables", "{0} Einstellungen · {1} änderbar"],
    ["{0} seleccionados / {1} resultados.", "{0} selected / {1} results.", "{0} sélectionnés / {1} résultats.", "{0} ausgewählt / {1} Ergebnisse."],
    ["{0} repetidores FM disponibles. HearHam.com · {1}. Cobertura parcial; no es un registro nacional completo.", "{0} FM repeaters available. HearHam.com · {1}. Partial coverage; not a complete national register.", "{0} relais FM disponibles. HearHam.com · {1}. Couverture partielle ; ce n'est pas un registre national complet.", "{0} FM-Repeater verfügbar. HearHam.com · {1}. Teilabdeckung; kein vollständiges nationales Verzeichnis."],
    ["Sin plantilla de repetidores para este pais (sin fuente verificada): no hay repetidores FM.", "No repeater template for this country (no verified source): there are no FM repeaters.", "Pas de modèle de relais pour ce pays (aucune source vérifiée) : aucun relais FM.", "Keine Repeater-Vorlage für dieses Land (keine geprüfte Quelle): keine FM-Repeater."],
    ["Selecciona una region o busca una localidad. Ningun canal se selecciona automaticamente.", "Select a region or search for a location. No channels are selected automatically.", "Sélectionnez une région ou recherchez une localité. Aucun canal n'est sélectionné automatiquement.", "Region wählen oder Ort suchen. Keine Kanäle werden automatisch ausgewählt."],
    ["Calculando prevision mensual...", "Calculating monthly forecast...", "Calcul de la prévision mensuelle...", "Monatsprognose wird berechnet..."],
    ["{0} canales anadidos al archivo local. La radio no se modifica.", "{0} channels added to the local file. The radio is unchanged.", "{0} canaux ajoutés au fichier local. Le talkie reste inchangé.", "{0} Kanäle zur lokalen Datei hinzugefügt. Das Funkgerät bleibt unverändert."],
    ["{0} pases. Solo prevision; no usar para CAT.", "{0} passes. Forecast only; do not use for CAT.", "{0} passages. Prévision uniquement ; ne pas utiliser pour CAT.", "{0} Überflüge. Nur Prognose; nicht für CAT verwenden."],
    ["{0} pases. {1} · {2}. Solo prevision; no usar para CAT.", "{0} passes. {1} · {2}. Forecast only; do not use for CAT.", "{0} passages. {1} · {2}. Prévision uniquement ; ne pas utiliser pour CAT.", "{0} Überflüge. {1} · {2}. Nur Prognose; nicht für CAT verwenden."],
    ["Cargar plantilla de pais", "Load country template", "Charger le modèle du pays", "Ländervorlage laden"],
    ["Exportar pases a calendario (.ics)", "Export passes to calendar (.ics)", "Exporter les passages vers un calendrier (.ics)", "Überflüge in Kalender exportieren (.ics)"],
    ["Calendario de pases escrito en el archivo elegido. No incluye tu posicion.", "Pass calendar written to the chosen file. It does not include your position.", "Calendrier des passages écrit dans le fichier choisi. Il n'inclut pas votre position.", "Überflugkalender in die gewählte Datei geschrieben. Er enthält Ihre Position nicht."],
    ["Descarga del calendario solicitada. Comprueba Descargas. No incluye tu posicion.", "Calendar download requested. Check Downloads. It does not include your position.", "Téléchargement du calendrier demandé. Vérifiez Téléchargements. Il n'inclut pas votre position.", "Kalender-Download angefordert. Prüfen Sie Downloads. Er enthält Ihre Position nicht."],
    ["Locator de la estacion DX (opcional, 4 a 8 caracteres)", "DX station locator (optional, 4 to 8 characters)", "Locator de la station DX (facultatif, 4 à 8 caractères)", "Locator der DX-Station (optional, 4 bis 8 Zeichen)"],
    ["Buscar pases mutuos con la estacion DX", "Find mutual passes with the DX station", "Rechercher les passages communs avec la station DX", "Gemeinsame Überflüge mit der DX-Station suchen"],
    ["Exportar pases a calendario", "Export passes to calendar", "Exporter les passages vers un calendrier", "Überflüge in Kalender exportieren"],
    ["Buscar pases mutuos", "Find mutual passes", "Rechercher les passages communs", "Gemeinsame Überflüge suchen"],
    ["Inicio comun UTC", "Common start UTC", "Début commun UTC", "Gemeinsamer Beginn UTC"],
    ["Fin comun UTC", "Common end UTC", "Fin commune UTC", "Gemeinsames Ende UTC"],
    ["Elevacion max. aqui", "Max. elevation here", "Élévation max. ici", "Max. Elevation hier"],
    ["Elevacion max. DX", "Max. elevation DX", "Élévation max. DX", "Max. Elevation DX"],
    ["{0} pases mutuos con {1} en {2} h. Horas UTC.", "{0} mutual passes with {1} in {2} h. Times in UTC.", "{0} passages communs avec {1} en {2} h. Heures UTC.", "{0} gemeinsame Überflüge mit {1} in {2} h. Zeiten in UTC."],
    ["Actualizar plantilla", "Update template", "Actualiser le modèle", "Vorlage aktualisieren"],
    ["Descargar canales del walkie (copia original)", "Download radio channels (original backup)", "Télécharger les canaux du talkie (sauvegarde originale)", "Funkgerätekanäle herunterladen (Originalsicherung)"],
    ["Selecciona aqui el modelo y autoriza la lectura. Conectar y leer muestra los canales del walkie a la izquierda; Descargar guarda una copia original. Edita, anade canales o arrastra una seleccion antes o despues de otra fila. Prepara las plantillas a la derecha. Solo Escribir modifica la radio y requiere respaldo completo.", "Select the model here and authorize reading. Connect and read shows the radio channels on the left; Download saves an original backup. Edit, add channels, or drag a selection before or after another row. Prepare templates on the right. Only Write changes the radio and requires a complete backup.", "Sélectionnez ici le modèle et autorisez la lecture. Connecter et lire affiche les canaux du talkie à gauche ; Télécharger enregistre une sauvegarde originale. Modifiez, ajoutez des canaux ou glissez une sélection avant ou après une autre ligne. Préparez les modèles à droite. Seule l'écriture modifie la radio et nécessite une sauvegarde complète.", "Hier das Modell auswählen und das Lesen erlauben. Verbinden und Lesen zeigt die Funkgerätekanäle links; Herunterladen speichert eine Originalsicherung. Kanäle bearbeiten, hinzufügen oder eine Auswahl vor bzw. hinter eine andere Zeile ziehen. Vorlagen rechts vorbereiten. Nur Schreiben ändert das Funkgerät und erfordert eine vollständige Sicherung."],
    ["Selecciona canales distintos para mover.", "Select distinct channels to move.", "Sélectionnez des canaux distincts à déplacer.", "Verschiedene Kanäle zum Verschieben auswählen."],
    ["Elige antes o despues para mover los canales.", "Choose before or after to move the channels.", "Choisissez avant ou après pour déplacer les canaux.", "Vorher oder nachher zum Verschieben der Kanäle wählen."],
    ["{0} canales movidos en el archivo local. La radio no se modifica.", "{0} channels moved in the local file. The radio is unchanged.", "{0} canaux déplacés dans le fichier local. La radio reste inchangée.", "{0} Kanäle in der lokalen Datei verschoben. Das Funkgerät bleibt unverändert."],
    ["No quedan memorias Quansheng libres para anadir canales.", "No free Quansheng memories remain for adding channels.", "Aucune mémoire Quansheng libre pour ajouter des canaux.", "Keine freien Quansheng-Speicher zum Hinzufügen von Kanälen vorhanden."],
    ["Copiar", "Copy", "Copier", "Kopieren"],
    ["Mover a...", "Move to...", "Déplacer vers...", "Verschieben nach..."],
    ["Selecciona canal plantilla con el mismo modo del lote", "Select a template channel matching the batch mode", "Choisissez un canal modèle du même mode que le lot", "Vorlagenkanal mit demselben Modus wie der Stapel auswählen"],
    ["{0} canales insertados desde la memoria {1} del archivo local. La radio no se modifica hasta Escribir y releer canales.", "{0} channels inserted starting at memory {1} in the local file. The radio is unchanged until Write and reread channels.", "{0} canaux insérés à partir de la mémoire {1} du fichier local. La radio reste inchangée avant Écrire et relire les canaux.", "{0} Kanäle ab Speicher {1} in die lokale Datei eingefügt. Das Funkgerät bleibt bis Schreiben und Kanäle erneut lesen unverändert."],
    ["Conectar y leer canales (solo lectura)", "Connect and read channels (read-only)", "Connecter et lire les canaux (lecture seule)", "Verbinden und Kanäle lesen (nur Lesen)"],
    ["Conectar y leer canales Quansheng", "Connect and read Quansheng channels", "Connecter et lire les canaux Quansheng", "Verbinden und Quansheng-Kanäle lesen"],
    ["Selecciona el modelo y autoriza la lectura en Copias y conexion. Conectar y leer muestra el banco activo en la columna izquierda sin crear permiso de escritura. Prepara una plantilla a la derecha y arrastra sus filas a la izquierda; los cambios quedan en el archivo local hasta escribir con respaldo completo.", "Select the model and authorize reading in Backups and connection. Connect and read shows the active bank in the left column without granting write permission. Prepare a template on the right and drag its rows to the left; changes remain in the local file until you write with a complete backup.", "Sélectionnez le modèle et autorisez la lecture dans Sauvegardes et connexion. Connecter et lire affiche la banque active à gauche sans autoriser l'écriture. Préparez un modèle à droite et glissez ses lignes à gauche ; les modifications restent dans le fichier local jusqu'à l'écriture avec une sauvegarde complète.", "Modell auswählen und Lesen unter Sicherungen und Verbindung erlauben. Verbinden und Lesen zeigt die aktive Bank links ohne Schreibberechtigung. Rechts eine Vorlage vorbereiten und deren Zeilen nach links ziehen; Änderungen bleiben bis zum Schreiben mit vollständiger Sicherung in der lokalen Datei."],
    ["Plantillas de canales", "Channel templates", "Modèles de canaux", "Kanalvorlagen"],
    ["PMR446 analogicos 1-16 (solo RX)", "Analog PMR446 1-16 (RX only)", "PMR446 analogiques 1-16 (RX seul)", "Analoge PMR446 1-16 (nur RX)"],
    ["Repetidores Bricohams Murcia (solo RX)", "Bricohams Murcia repeaters (RX only)", "Relais Bricohams Murcie (RX seul)", "Bricohams-Murcia-Relais (nur RX)"],
    ["Preparar plantilla para arrastrar", "Prepare template for dragging", "Préparer le modèle à glisser", "Vorlage zum Ziehen vorbereiten"],
    ["Seleccionar todos los canales para cargar", "Select all channels to load", "Sélectionner tous les canaux à charger", "Alle zu ladenden Kanäle auswählen"],
    ["Leer la radio reemplazara la edicion local de canales. Guarda primero los cambios que quieras conservar. Continuar?", "Reading the radio will replace local channel edits. Save any changes you want to keep first. Continue?", "La lecture de la radio remplacera les modifications locales des canaux. Enregistrez d'abord les modifications à conserver. Continuer ?", "Das Lesen des Funkgeräts ersetzt lokale Kanaländerungen. Gewünschte Änderungen zuerst speichern. Fortfahren?"],
    ["Arrastra para mover o copiar", "Drag to move or copy", "Glisser pour déplacer ou copier", "Zum Verschieben oder Kopieren ziehen"],
    ["Arrastra al walkie para insertar", "Drag into the radio table to insert", "Glisser dans la table radio pour insérer", "Zum Einfügen in die Funkgerätetabelle ziehen"],
    ["Canales del walkie: arrastra o pega aqui", "Radio channels: drag or paste here", "Canaux de la radio : glisser ou coller ici", "Funkgerätekanäle: hierher ziehen oder einfügen"],
    ["Canales para cargar: arrastra o pega aqui", "Channels to load: drag or paste here", "Canaux à charger : glisser ou coller ici", "Zu ladende Kanäle: hierher ziehen oder einfügen"],
    ["Seleccionar canal {0}", "Select channel {0}", "Sélectionner le canal {0}", "Kanal {0} auswählen"],
    ["Seleccionar {0}", "Select {0}", "Sélectionner {0}", "{0} auswählen"],
    ["{0} canales para cargar.", "{0} channels to load.", "{0} canaux à charger.", "{0} Kanäle zum Laden."],
    ["Sin canales para cargar: preparalos en Canales o Satelites, o copia canales del walkie.", "No channels to load: prepare them in Channels or Satellites, or copy radio channels.", "Aucun canal à charger : préparez-les dans Canaux ou Satellites, ou copiez les canaux de la radio.", "Keine Kanäle zum Laden: unter Kanäle oder Satelliten vorbereiten oder Funkgerätekanäle kopieren."],
    ["El walkie necesita al menos un canal FM que sirva de plantilla para cargar canales de catalogo.", "The radio needs at least one FM channel as a template for loading catalog channels.", "La radio nécessite au moins un canal FM comme modèle pour charger les canaux du catalogue.", "Das Funkgerät benötigt mindestens einen FM-Kanal als Vorlage zum Laden von Katalogkanälen."],
    ["Lee o abre primero los canales del walkie.", "Read or open radio channels first.", "Lisez ou ouvrez d'abord les canaux de la radio.", "Zuerst Funkgerätekanäle lesen oder öffnen."],
    ["Selecciona los canales que quieres cargar.", "Select the channels you want to load.", "Sélectionnez les canaux à charger.", "Die zu ladenden Kanäle auswählen."],
    ["No hay canales que insertar.", "No channels to insert.", "Aucun canal à insérer.", "Keine Kanäle zum Einfügen."],
    ["Los preparados en Canales y Satelites (repetidores, PMR446, SAT y Doppler, aeropuertos, FM, CSV) y los que copies del walkie.", "Channels prepared in Channels and Satellites (repeaters, PMR446, SAT and Doppler, airports, FM, CSV) and copies from the radio.", "Canaux préparés dans Canaux et Satellites (relais, PMR446, SAT et Doppler, aéroports, FM, CSV) et copies de la radio.", "Unter Kanäle und Satelliten vorbereitete Kanäle (Relais, PMR446, SAT und Doppler, Flughäfen, FM, CSV) und Kopien aus dem Funkgerät."],
    ["Se crea solo RX sobre la plantilla FM, como el resto de canales anadidos desde esta web.", "Created RX only from the FM template, like other channels added from this website.", "Créé en réception seule à partir du modèle FM, comme les autres canaux ajoutés depuis ce site.", "Wie andere über diese Website hinzugefügte Kanäle wird er aus der FM-Vorlage nur für RX erstellt."],
    ["Arrastra un canal del walkie para cambiar su posicion. Arrastra canales entre las dos tablas, o seleccionalos y usa Copiar y Pegar (Ctrl+C / Ctrl+V con la tabla enfocada): en el walkie se insertan delante de la fila elegida o, sin seleccion, al final. Nada se escribe en la radio hasta pulsar Escribir y releer canales.", "Drag a radio channel to change its position. Drag channels between the two tables, or select them and use Copy and Paste (Ctrl+C / Ctrl+V with the table focused): radio channels are inserted before the selected row or at the end if none is selected. Nothing is written to the radio until you click Write and reread channels.", "Glissez un canal de la radio pour changer sa position. Glissez les canaux entre les deux tables, ou sélectionnez-les et utilisez Copier et Coller (Ctrl+C / Ctrl+V avec le focus dans la table) : ils sont insérés avant la ligne choisie ou à la fin sans sélection. Rien n'est écrit sur la radio avant de cliquer sur Écrire et relire les canaux.", "Funkgerätekanäle zum Umordnen ziehen. Kanäle zwischen den Tabellen ziehen oder auswählen und Kopieren und Einfügen nutzen (Strg+C / Strg+V bei fokussierter Tabelle): Einfügen vor der ausgewählten Zeile oder ohne Auswahl am Ende. Erst Schreiben und Kanäle erneut lesen schreibt ins Funkgerät."],
    ["Soltar canales en el walkie", "Drop channels into the radio table", "Déposer les canaux dans la table radio", "Kanäle in der Funkgerätetabelle ablegen"],
    ["Soltar canales en la tabla para cargar", "Drop channels into the load table", "Déposer les canaux dans la table à charger", "Kanäle in der Ladetabelle ablegen"],
    ["Copiar canales", "Copy channels", "Copier les canaux", "Kanäle kopieren"],
    ["Pegar canales", "Paste channels", "Coller les canaux", "Kanäle einfügen"],
    ["Anadir canal","Add channel","Ajouter un canal","Kanal hinzufügen"],
    ["Numero de memoria (1-1024; vacio = al final)","Memory number (1-1024; blank = at the end)","Numéro de mémoire (1-1024 ; vide = à la fin)","Speichernummer (1-1024; leer = am Ende)"],
    ["TX nominal MHz (vacio = igual que RX)","Nominal TX MHz (blank = same as RX)","TX nominal MHz (vide = identique à RX)","Nominale TX MHz (leer = wie RX)"],
    ["Anadir al archivo local","Add to local file","Ajouter au fichier local","Zur lokalen Datei hinzufügen"],
    ["Antes","Before","Avant","Davor"],
    ["Despues","After","Après","Danach"],
    ["Canales del walkie","Radio channels","Canaux de la radio","Funkgerätekanäle"],
    ["Copiar seleccion","Copy selection","Copier la sélection","Auswahl kopieren"],
    ["Pegar aqui","Paste here","Coller ici","Hier einfügen"],
    ["Mover","Move","Déplacer","Verschieben"],
    ["Canales para cargar","Channels to load","Canaux à charger","Zu ladende Kanäle"],
    ["Cargar seleccion al final del walkie","Load selection at the end of the radio","Charger la sélection à la fin de la radio","Auswahl am Ende des Funkgeräts laden"],
    ["Copiar canal local Quansheng","Copy local Quansheng channel","Copier un canal Quansheng local","Lokalen Quansheng-Kanal kopieren"],
    ["Mover canal local Quansheng","Move local Quansheng channel","Déplacer un canal Quansheng local","Lokalen Quansheng-Kanal verschieben"],
    ["Copiar canales del walkie","Copy radio channels","Copier les canaux de la radio","Funkgerätekanäle kopieren"],
    ["Copiar canales para cargar","Copy channels to load","Copier les canaux à charger","Zu ladende Kanäle kopieren"],
    ["Pegar canales en el walkie","Paste channels into the radio","Coller les canaux dans la radio","Kanäle ins Funkgerät einfügen"],
    ["Pegar canales en la tabla para cargar","Paste channels into the load table","Coller les canaux dans la table à charger","Kanäle in die Ladetabelle einfügen"],
    ["Cargar canales seleccionados","Load selected channels","Charger les canaux sélectionnés","Ausgewählte Kanäle laden"],
    ["Anadir canal Quansheng local","Add local Quansheng channel","Ajouter un canal Quansheng local","Lokalen Quansheng-Kanal hinzufügen"],
    ["Idioma", "Language", "Langue", "Sprache"],
    ["Inicio", "Home", "Accueil", "Start"],
    ["Radios", "Radios", "Radios", "Funkgeräte"],
    ["Ayuda", "Help", "Aide", "Hilfe"],
    ["Modelos de radio", "Radio models", "Modèles de radio", "Funkgerätemodelle"],
    ["Conexion y copias", "Connection and backups", "Connexion et sauvegardes", "Verbindung und Sicherungen"],
    ["Codeplug", "Codeplug", "Codeplug", "Codeplug"],
    ["Firmware", "Firmware", "Firmware", "Firmware"],
    ["Herramientas", "Tools", "Outils", "Werkzeuge"],
    ["Seguimiento CAT de satelites", "CAT satellite tracking", "Suivi CAT des satellites", "CAT-Satellitenverfolgung"],
    ["/ Satelites", "/ Satellites", "/ Satellites", "/ Satelliten"],
    ["/ Radios", "/ Radios", "/ Radios", "/ Funkgeräte"],
    ["/ Antenas", "/ Antennas", "/ Antennes", "/ Antennen"],
    ["/ Inicio", "/ Home", "/ Accueil", "/ Start"],
    ["/ Estacion / Herramientas de radio", "/ Station / Radio tools", "/ Station / Outils radio", "/ Station / Funk-Werkzeuge"],
    ["/ Estación remota (host/agente Python)", "/ Remote station (Python host/agent)", "/ Station distante (hôte/agent Python)", "/ Remote-Station (Python-Host/-Agent)"],
    ["/ Ayuda y soporte", "/ Help and support", "/ Aide et assistance", "/ Hilfe und Support"],
    ["/ AnyTone Beta", "/ AnyTone Beta", "/ AnyTone Bêta", "/ AnyTone Beta"],
    ["/ Yaesu FTX-1", "/ Yaesu FTX-1", "/ Yaesu FTX-1", "/ Yaesu FTX-1"],
    ["/ Icom transversores", "/ Icom transverters", "/ Transverters Icom", "/ Icom-Transverter"],
    ["/ Remote shack", "/ Remote shack", "/ Remote shack", "/ Remote Shack"],
    ["Proximo pase", "Next pass", "Prochain passage", "Nächster Überflug"],
    ["Calculando el proximo pase...", "Calculating the next pass...", "Calcul du prochain passage...", "Nächster Überflug wird berechnet..."],
    ["Configura tu ubicacion para ver el proximo pase.", "Set your location to see the next pass.", "Configurez votre position pour voir le prochain passage.", "Lege deinen Standort fest, um den nächsten Überflug zu sehen."],
    ["Configurar ubicacion", "Set location", "Configurer la position", "Standort festlegen"],
    ["Ver el pase en Satelites", "View the pass in Satellites", "Voir le passage dans Satellites", "Überflug in Satelliten ansehen"],
    ["Ir a Satelites", "Go to Satellites", "Aller à Satellites", "Zu Satelliten"],
    ["Hora de inicio", "Start time", "Heure de début", "Startzeit"],
    ["Empieza en", "Starts in", "Commence dans", "Beginnt in"],
    ["Termina en", "Ends in", "Se termine dans", "Endet in"],
    ["No hay pases de 10 grados o mas en las proximas 24 horas.", "No passes of 10 degrees or more in the next 24 hours.", "Aucun passage de 10 degrés ou plus dans les prochaines 24 heures.", "Keine Überflüge mit 10 Grad oder mehr in den nächsten 24 Stunden."],
    ["No se pudieron cargar los datos orbitales. Abre Satelites para ver mas detalles.", "The orbital data could not be loaded. Open Satellites for more details.", "Les données orbitales n’ont pas pu être chargées. Ouvrez Satellites pour plus de détails.", "Die Bahndaten konnten nicht geladen werden. Öffne Satelliten für Details."],
    ["Los datos orbitales tienen {0} de antiguedad y estan caducados. Actualiza la lista en Satelites.", "The orbital data is {0} old and has expired. Update the list in Satellites.", "Les données orbitales datent de {0} et sont périmées. Mettez à jour la liste dans Satellites.", "Die Bahndaten sind {0} alt und abgelaufen. Aktualisiere die Liste in Satelliten."],
    ["Continuar con {0}", "Continue with {0}", "Continuer avec {0}", "Weiter mit {0}"],
    ["Elegir otra radio", "Choose another radio", "Choisir une autre radio", "Anderes Funkgerät wählen"],
    ["Elige tu radio para ver sus herramientas", "Choose your radio to see its tools", "Choisissez votre radio pour voir ses outils", "Wähle dein Funkgerät, um seine Werkzeuge zu sehen"],
    ["Elegir radio", "Choose radio", "Choisir une radio", "Funkgerät wählen"],
    ["Elige tu familia de radio y entra en la tarea que necesitas.", "Choose your radio family and go straight to the task you need.", "Choisissez votre famille de radios et accédez à la tâche voulue.", "Wähle deine Gerätefamilie und gehe direkt zur gewünschten Aufgabe."],
    ["Tareas de {0}", "{0} tasks", "Tâches de {0}", "Aufgaben für {0}"],
    ["Rojo: escribe en la radio. Azul: prepara datos locales. Discontinuo: edita datos locales. Sin marca: solo consulta.", "Red: writes to the radio. Blue: prepares local data. Dashed: edits local data. No mark: view only.", "Rouge : écrit dans la radio. Bleu : prépare des données locales. Pointillé : modifie des données locales. Sans marque : consultation seule.", "Rot: schreibt ins Funkgerät. Blau: bereitet lokale Daten vor. Gestrichelt: bearbeitet lokale Daten. Ohne Markierung: nur ansehen."],
    ["Saltar al contenido", "Skip to content", "Aller au contenu", "Zum Inhalt springen"],
    ["Bricohams Radio Workspace: inicio", "Bricohams Radio Workspace: home", "Bricohams Radio Workspace : accueil", "Bricohams Radio Workspace: Startseite"],
    ["TU ESTACION", "YOUR STATION", "VOTRE STATION", "DEINE STATION"],
    ["Vista general", "Overview", "Vue d’ensemble", "Übersicht"],
    ["/ Vista general", "/ Overview", "/ Vue d’ensemble", "/ Übersicht"],
    ["Navegacion principal", "Main navigation", "Navigation principale", "Hauptnavigation"],
    ["Cerrar menu", "Close menu", "Fermer le menu", "Menü schließen"],
    ["Ayuda y soporte", "Help and support", "Aide et assistance", "Hilfe und Support"],
    ["PASOS", "STEPS", "ÉTAPES", "SCHRITTE"],
    ["Pasos de este espacio", "Workspace steps", "Étapes de cet espace", "Schritte in diesem Bereich"],
    ["Copias y conexión", "Backups and connection", "Sauvegardes et connexion", "Sicherungen und Verbindung"],
    ["Canales y contactos", "Channels and contacts", "Canaux et contacts", "Kanäle und Kontakte"],
    ["Canales", "Channels", "Canaux", "Kanäle"],
    ["Satélites", "Satellites", "Satellites", "Satelliten"],
    ["Sin envio de datos a servidores.", "No data sent to servers.", "Aucune donnée envoyée aux serveurs.", "Keine Datenübertragung an Server."],
    ["Copias antes de escribir.", "Back up before writing.", "Sauvegarder avant d’écrire.", "Sichern vor dem Schreiben."],
    ["BETA - EN VALIDACION", "BETA - UNDER VALIDATION", "BÊTA - EN COURS DE VALIDATION", "BETA - IN VALIDIERUNG"],
    ["SIN CUENTA · SIN SUBIDAS", "NO ACCOUNT · NO UPLOADS", "SANS COMPTE · SANS TÉLÉVERSEMENT", "OHNE KONTO · OHNE UPLOADS"],
    ["Local · instalado", "Local · installed", "Local · installé", "Lokal · installiert"],
    ["Conectar", "Connect", "Connecter", "Verbinden"],
    ["Sin conexión.", "Disconnected.", "Déconnecté.", "Nicht verbunden."],
    ["/ GPL-3.0-or-later / Sin garantia", "/ GPL-3.0-or-later / No warranty", "/ GPL-3.0-or-later / Sans garantie", "/ GPL-3.0-or-later / Ohne Gewährleistung"],
    ["Instalar en local", "Install locally", "Installer en local", "Lokal installieren"],
    ["Codigo fuente", "Source code", "Code source", "Quellcode"],
    ["· No afiliado a OpenGD77, grid.radio, F4HWN ni Quansheng.", "· Not affiliated with OpenGD77, grid.radio, F4HWN or Quansheng.", "· Sans affiliation avec OpenGD77, grid.radio, F4HWN ou Quansheng.", "· Nicht mit OpenGD77, grid.radio, F4HWN oder Quansheng verbunden."],
    ["RADIOAFICIÓN · HAZLO TÚ MISMO", "AMATEUR RADIO · DO IT YOURSELF", "RADIOAMATEUR · FAITES-LE VOUS-MÊME", "AMATEURFUNK · SELBER MACHEN"],
    ["Tus radios.", "Your radios.", "Vos radios.", "Deine Funkgeräte."],
    ["Un punto de partida.", "One starting point.", "Un point de départ.", "Ein Ausgangspunkt."],
    ["Elige tu familia y conecta desde este navegador.", "Choose your radio family and connect from this browser.", "Choisissez votre famille de radios et connectez-vous depuis ce navigateur.", "Wähle deine Gerätefamilie und verbinde sie über diesen Browser."],
    ["Copias automaticas antes de escribir, sin mezclar compatibilidades.", "Automatic backups before writing, without mixing compatibility requirements.", "Sauvegardes automatiques avant écriture, sans confondre les compatibilités.", "Automatische Sicherungen vor dem Schreiben, ohne Kompatibilitäten zu vermischen."],
    ["Primeros pasos, controladores y preguntas frecuentes", "Getting started, drivers and frequently asked questions", "Premiers pas, pilotes et questions fréquentes", "Erste Schritte, Treiber und häufige Fragen"],
    ["Quansheng de 0 a 100 %", "Quansheng from start to finish", "Quansheng de A à Z", "Quansheng von Anfang bis Ende"],
    ["Atlas tecnico UV-K5 V3", "UV-K5 V3 technical atlas", "Atlas technique UV-K5 V3", "Technischer Atlas UV-K5 V3"],
    ["Biblioteca de firmware", "Firmware library", "Bibliothèque de firmwares", "Firmware-Bibliothek"],
    ["Codeplug y canales", "Codeplug and channels", "Codeplug et canaux", "Codeplug und Kanäle"],
    ["Multiboot y Multiconfig", "Multiboot and Multiconfig", "Multiboot et Multiconfig", "Multiboot und Multiconfig"],
    ["Entrar al espacio", "Open workspace", "Ouvrir l’espace", "Bereich öffnen"],
    ["Radios compatibles con OpenGD77", "OpenGD77-compatible radios", "Radios compatibles OpenGD77", "OpenGD77-kompatible Funkgeräte"],
    ["Solo UV-K1 / UV-K5 V3 compatibles", "Compatible UV-K1 / UV-K5 V3 only", "UV-K1 / UV-K5 V3 compatibles uniquement", "Nur kompatible UV-K1 / UV-K5 V3"],
    ["Lee el codeplug y la calibracion de radios compatibles. Edita canales FM y DMR localmente; las escrituras quedan bloqueadas sin respaldo completo del firmware.", "Read the codeplug and calibration of compatible radios. Edit FM and DMR channels locally; writing remains blocked without a complete firmware backup.", "Lisez le codeplug et l’étalonnage des radios compatibles. Modifiez les canaux FM et DMR localement ; l’écriture reste bloquée sans sauvegarde complète du firmware.", "Codeplug und Kalibrierung kompatibler Geräte lesen. FM- und DMR-Kanäle lokal bearbeiten; Schreiben bleibt ohne vollständige Firmware-Sicherung gesperrt."],
    ["Consulta y verifica slots de UV-K1 y UV-K5 V3 compatibles. Modifica slots y bancos solo tras respaldar la calibracion, la Flash externa y Main.", "Inspect and verify slots on compatible UV-K1 and UV-K5 V3 radios. Modify slots and banks only after backing up calibration, external Flash and Main.", "Consultez et vérifiez les slots des UV-K1 et UV-K5 V3 compatibles. Ne modifiez les slots et banques qu’après sauvegarde de l’étalonnage, de la Flash externe et de Main.", "Slots kompatibler UV-K1 und UV-K5 V3 prüfen. Slots und Bänke erst nach Sicherung von Kalibrierung, externem Flash und Main ändern."],
    ["Conexion USB / Serial", "USB / Serial connection", "Connexion USB / série", "USB-/Seriell-Verbindung"],
    ["Copia automatica de calibracion", "Automatic calibration backup", "Sauvegarde automatique de l’étalonnage", "Automatische Kalibrierungssicherung"],
    ["Editor de canales existentes", "Existing channel editor", "Éditeur des canaux existants", "Editor für vorhandene Kanäle"],
    ["Lectura del codeplug estandar", "Standard codeplug reading", "Lecture du codeplug standard", "Standard-Codeplug lesen"],
    ["4 slots editables + Main protegido", "4 editable slots + protected Main", "4 slots modifiables + Main protégé", "4 bearbeitbare Slots + geschütztes Main"],
    ["Restablecer bancos CFG 1-4", "Reset CFG 1–4 banks", "Réinitialiser les banques CFG 1–4", "Bänke CFG 1–4 zurücksetzen"],
    ["CRC despues de instalar", "CRC after installation", "CRC après installation", "CRC nach der Installation"],
    ["Backup Flash con lectura fisica y CRC", "Flash backup with physical read and CRC", "Sauvegarde Flash avec lecture physique et CRC", "Flash-Sicherung mit physischem Lesen und CRC"],
    ["Como empezar", "Getting started", "Pour commencer", "Erste Schritte"],
    ["Identifica tu equipo", "Identify your radio", "Identifiez votre radio", "Gerät identifizieren"],
    ["Modelo, revision y firmware.", "Model, revision and firmware.", "Modèle, révision et firmware.", "Modell, Revision und Firmware."],
    ["Copia automatica", "Automatic backup", "Sauvegarde automatique", "Automatische Sicherung"],
    ["Persistida y verificada con SHA-256.", "Persisted and verified with SHA-256.", "Enregistrée et vérifiée avec SHA-256.", "Dauerhaft gespeichert und mit SHA-256 geprüft."],
    ["Opera con proteccion", "Operate with protection", "Opérez avec protection", "Geschützt arbeiten"],
    ["Sin respaldo suficiente, no se escribe.", "No writing without a sufficient backup.", "Aucune écriture sans sauvegarde suffisante.", "Kein Schreiben ohne ausreichende Sicherung."],
    ["← Todos los espacios", "← All workspaces", "← Tous les espaces", "← Alle Bereiche"],
    ["Prepara tu equipo", "Prepare your radio", "Préparez votre radio", "Gerät vorbereiten"],
    ["Conexion real desde este navegador. Al conectar se inicia una copia automatica local. Ninguna escritura se habilita antes de verificar el respaldo requerido.", "Real connection from this browser. Connecting starts an automatic local backup. No writing is enabled until the required backup is verified.", "Connexion réelle depuis ce navigateur. La connexion lance une sauvegarde locale automatique. Aucune écriture n’est autorisée avant vérification de la sauvegarde requise.", "Direkte Verbindung über diesen Browser. Beim Verbinden beginnt eine automatische lokale Sicherung. Schreiben wird erst nach Prüfung der erforderlichen Sicherung freigegeben."],
    ["Modelo / familia de hardware", "Model / hardware family", "Modèle / famille matérielle", "Modell / Hardwarefamilie"],
    ["Selecciona tu equipo", "Select your radio", "Sélectionnez votre radio", "Gerät auswählen"],
    ["Selecciona un modelo para consultar su conexion.", "Select a model to view connection details.", "Sélectionnez un modèle pour voir sa connexion.", "Modell auswählen, um Verbindungsdetails anzuzeigen."],
    ["Firmware necesario", "Required firmware", "Firmware requis", "Erforderliche Firmware"],
    ["El equipo debe tener instalado el firmware OpenGD77 correspondiente a su modelo.", "The radio must have the OpenGD77 firmware for its model installed.", "La radio doit disposer du firmware OpenGD77 correspondant à son modèle.", "Auf dem Gerät muss die zum Modell passende OpenGD77-Firmware installiert sein."],
    ["Multiboot requiere F4HWN v6.0.0 o posterior con soporte Multiboot. No es compatible con cualquier UV-K5.", "Multiboot requires F4HWN v6.0.0 or later with Multiboot support. Not every UV-K5 is compatible.", "Multiboot nécessite F4HWN v6.0.0 ou ultérieur avec prise en charge Multiboot. Tous les UV-K5 ne sont pas compatibles.", "Multiboot erfordert F4HWN ab v6.0.0 mit Multiboot-Unterstützung. Nicht jedes UV-K5 ist kompatibel."],
    ["He comprobado el modelo y el firmware. Autorizo leer la radio y guardar automaticamente copias locales.", "I have checked the model and firmware. I authorize reading the radio and automatically saving local backups.", "J’ai vérifié le modèle et le firmware. J’autorise la lecture de la radio et l’enregistrement automatique de sauvegardes locales.", "Ich habe Modell und Firmware geprüft. Ich erlaube das Auslesen des Geräts und das automatische Speichern lokaler Sicherungen."],
    ["Modo PRO (esta sesion)", "PRO mode (this session)", "Mode PRO (cette session)", "PRO-Modus (diese Sitzung)"],
    [": autorizo la lectura y las acciones que pulse sin confirmaciones adicionales. Debo seleccionar el modelo correcto. No desactiva CRC, permisos USB ni la proteccion de Main; el respaldo solo se puede omitir con la casilla expresa de abajo.", ": I authorize reading and the actions I click without additional confirmations. I must select the correct model. This does not disable CRC, USB permissions or Main protection; the backup can only be skipped with the explicit checkbox below.", " : j’autorise la lecture et les actions sélectionnées sans confirmation supplémentaire. Je dois choisir le bon modèle. Les CRC, permissions USB et la protection de Main restent actifs ; la sauvegarde ne peut être ignorée que via la case explicite ci-dessous.", ": Ich erlaube Lesezugriffe und angeklickte Aktionen ohne zusätzliche Bestätigung. Ich muss das richtige Modell wählen. CRC, USB-Berechtigungen und Main-Schutz bleiben aktiv; die Sicherung lässt sich nur mit dem ausdrücklichen Kontrollkästchen unten überspringen."],
    ["PRO: omitir copia de seguridad", "PRO: skip backup", "PRO : ignorer la sauvegarde", "PRO: Sicherung überspringen"],
    [" (solo Quansheng). Escribir sin copia puede dejar la radio inservible si algo falla.", " (Quansheng only). Writing without a backup may brick the radio if anything fails.", " (Quansheng uniquement). Écrire sans sauvegarde peut rendre la radio inutilisable en cas d’échec.", " (nur Quansheng). Schreiben ohne Sicherung kann das Gerät unbrauchbar machen, falls etwas fehlschlägt."],
    ["Conectar y respaldar", "Connect and back up", "Connecter et sauvegarder", "Verbinden und sichern"],
    ["Desconectar", "Disconnect", "Déconnecter", "Trennen"],
    ["Progreso de la operacion", "Operation progress", "Progression de l’opération", "Fortschritt des Vorgangs"],
    ["Escrituras bloqueadas: sin copia verificada.", "Writing blocked: no verified backup.", "Écriture bloquée : aucune sauvegarde vérifiée.", "Schreiben gesperrt: keine geprüfte Sicherung."],
    ["Abrir OpenGD77 CPS", "Open OpenGD77 CPS", "Ouvrir OpenGD77 CPS", "OpenGD77 CPS öffnen"],
    ["Abrir herramientas Bricohams", "Open Bricohams tools", "Ouvrir les outils Bricohams", "Bricohams-Werkzeuge öffnen"],
    ["Alternativa externa. Desconecta aqui antes de abrir otra herramienta; esta no hereda la proteccion de nuestras copias.", "External alternative. Disconnect here before opening another tool; it does not inherit our backup protection.", "Solution externe. Déconnectez-vous ici avant d’ouvrir un autre outil ; il n’hérite pas de la protection de nos sauvegardes.", "Externe Alternative. Hier trennen, bevor ein anderes Werkzeug geöffnet wird; es übernimmt unseren Sicherungsschutz nicht."],
    ["Guias de las referencias", "Reference guides", "Guides de référence", "Referenzanleitungen"],
    ["Seleccionar guia", "Select guide", "Choisir un guide", "Anleitung auswählen"],
    ["Preparar y conectar", "Prepare and connect", "Préparer et connecter", "Vorbereiten und verbinden"],
    ["Configurar canales", "Configure channels", "Configurer les canaux", "Kanäle konfigurieren"],
    ["Copias y archivos", "Backups and files", "Sauvegardes et fichiers", "Sicherungen und Dateien"],
    ["Copias y recuperacion", "Backups and recovery", "Sauvegardes et récupération", "Sicherungen und Wiederherstellung"],
    ["Asociacion predeterminada de slots y bancos", "Default slot and bank mapping", "Association par défaut des slots et banques", "Standardzuordnung von Slots und Bänken"],
    ["Esquema de referencia; no representa el estado de una radio conectada.", "Reference diagram; it does not show the state of a connected radio.", "Schéma de référence ; ne représente pas l’état d’une radio connectée.", "Referenzschema; zeigt nicht den Zustand eines verbundenen Geräts."],
    ["Operaciones reales", "Radio operations", "Opérations radio", "Geräteaktionen"],
    ["Copias locales de esta web", "This site's local backups", "Sauvegardes locales de ce site", "Lokale Sicherungen dieser Website"],
    ["Se guardan en IndexedDB en este navegador y origen. Exportalas: borrar datos del navegador elimina las copias locales. Incluyen canales y otros datos privados; no las publiques.", "Stored in IndexedDB in this browser and origin. Export them: clearing browser data deletes local backups. They include channels and other private data; do not publish them.", "Enregistrées dans IndexedDB pour ce navigateur et cette origine. Exportez-les : effacer les données du navigateur supprime les sauvegardes locales. Elles contiennent des canaux et d’autres données privées ; ne les publiez pas.", "In IndexedDB dieses Browsers und Ursprungs gespeichert. Exportieren: Das Löschen von Browserdaten entfernt lokale Sicherungen. Sie enthalten Kanäle und private Daten; nicht veröffentlichen."],
    ["Actualizar historial", "Refresh history", "Actualiser l’historique", "Verlauf aktualisieren"],
    ["Registro de operaciones", "Operation log", "Journal des opérations", "Vorgangsprotokoll"],
    ["Registro local", "Local log", "Journal local", "Lokales Protokoll"],
    ["Beta: antes de escribir, verifica.", "Beta: verify before writing.", "Bêta : vérifiez avant d’écrire.", "Beta: Vor dem Schreiben prüfen."],
    ["En fase de validacion: lectura USB probada en una unidad declarada UV-K5 V3 con F4HWN v6.0.0; no se han probado escrituras fisicas ni radios OpenGD77. No es una certificacion de todos los modelos. La seleccion de modelo Quansheng es manual. No cierres ni desconectes durante una operacion.", "Under validation: USB reading tested on one unit reported as UV-K5 V3 with F4HWN v6.0.0; physical writes and OpenGD77 radios have not been tested. This does not certify all models. Quansheng model selection is manual. Do not close or disconnect during an operation.", "En cours de validation : lecture USB testée sur une unité déclarée UV-K5 V3 avec F4HWN v6.0.0 ; aucune écriture physique ni radio OpenGD77 testée. Cela ne certifie pas tous les modèles. Le choix du modèle Quansheng est manuel. Ne fermez pas et ne déconnectez pas pendant une opération.", "In Validierung: USB-Lesen an einem als UV-K5 V3 mit F4HWN v6.0.0 angegebenen Gerät getestet; physische Schreibvorgänge und OpenGD77-Geräte wurden nicht getestet. Keine Zertifizierung aller Modelle. Quansheng-Modellauswahl erfolgt manuell. Während eines Vorgangs nicht schließen oder trennen."],
    ["Documentacion de referencia", "Reference documentation", "Documentation de référence", "Referenzdokumentation"],
    ["Controladores USB y solucion de errores", "USB drivers and troubleshooting", "Pilotes USB et dépannage", "USB-Treiber und Fehlerbehebung"],
    ["Puesta en marcha de 0 a 100 %", "Complete setup walkthrough", "Mise en route de A à Z", "Vollständige Einrichtung"],
    ["Guia de UV Studio ↗", "UV Studio guide ↗", "Guide UV Studio ↗", "UV-Studio-Anleitung ↗"],
    ["Nombre", "Name", "Nom", "Name"],
    ["Modo", "Mode", "Mode", "Modus"],
    ["Zona", "Zone", "Zone", "Zone"],
    ["Acciones", "Actions", "Actions", "Aktionen"],
    ["Elegir", "Select", "Choisir", "Auswählen"],
    ["Fuente", "Source", "Source", "Quelle"],
    ["Estado", "Status", "État", "Status"],
    ["Funcion", "Function", "Fonction", "Funktion"],
    ["Estado en esta web", "Status on this site", "État sur ce site", "Status auf dieser Website"],
    ["Ancho de banda", "Bandwidth", "Largeur de bande", "Bandbreite"],
    ["Guardar", "Save", "Enregistrer", "Speichern"],
    ["Editar", "Edit", "Modifier", "Bearbeiten"],
    ["Quitar", "Remove", "Retirer", "Entfernen"],
    ["Eliminar", "Delete", "Supprimer", "Löschen"],
    ["Cancelar", "Cancel", "Annuler", "Abbrechen"],
    ["Cancelar edicion", "Cancel editing", "Annuler la modification", "Bearbeitung abbrechen"],
    ["Seleccionar visibles", "Select visible", "Sélectionner les éléments visibles", "Sichtbare auswählen"],
    ["Solo recepcion", "Receive only", "Réception seule", "Nur Empfang"],
    ["solo recepcion", "receive only", "réception seule", "nur Empfang"],
    ["Solo RX", "RX only", "RX uniquement", "Nur RX"],
    ["Pendiente de verificar", "Verification pending", "À vérifier", "Prüfung ausstehend"],
    ["Procedencia", "Provenance", "Provenance", "Herkunft"],
    ["Notas", "Notes", "Notes", "Hinweise"],
    ["Tipo", "Type", "Type", "Typ"],
    ["Tamano", "Size", "Taille", "Größe"],
    ["Version", "Version", "Version", "Version"],
    ["Fecha", "Date", "Date", "Datum"],
    ["Origen", "Source", "Origine", "Quelle"],
    ["Destino", "Destination", "Destination", "Ziel"],
    ["Descripcion", "Description", "Description", "Beschreibung"],
    ["Repetidores", "Repeaters", "Répéteurs", "Relais"],
    ["Contactos DMR", "DMR contacts", "Contacts DMR", "DMR-Kontakte"],
    ["SAT / pases", "SAT / passes", "SAT / passages", "SAT / Überflüge"],
    ["Tipo de datos", "Data type", "Type de données", "Datentyp"],
    ["Filtrar resultados visibles por nombre / indicativo / ID", "Filter visible results by name / call sign / ID", "Filtrer les résultats visibles par nom / indicatif / ID", "Sichtbare Ergebnisse nach Name / Rufzeichen / ID filtern"],
    ["Pais (nombre del proveedor, p. ej. Spain)", "Country (provider's name, e.g. Spain)", "Pays (nom utilisé par le fournisseur, p. ex. Spain)", "Land (Bezeichnung des Anbieters, z. B. Spain)"],
    ["Zona / estado / provincia (opcional)", "Region / state / province (optional)", "Région / état / province (facultatif)", "Region / Bundesland / Provinz (optional)"],
    ["Canales preparados", "Staged channels", "Canaux préparés", "Vorbereitete Kanäle"],
    ["Contactos preparados", "Staged contacts", "Contacts préparés", "Vorbereitete Kontakte"],
    ["Canal", "Channel", "Canal", "Kanal"],
    ["Contacto", "Contact", "Contact", "Kontakt"],
    ["Frecuencia", "Frequency", "Fréquence", "Frequenz"],
    ["Latitud", "Latitude", "Latitude", "Breitengrad"],
    ["Longitud", "Longitude", "Longitude", "Längengrad"],
    ["Altitud (m)", "Altitude (m)", "Altitude (m)", "Höhe (m)"],
    ["Usar ubicacion del navegador", "Use browser location", "Utiliser la position du navigateur", "Browserstandort verwenden"],
    ["Descargar proyecto JSON", "Download JSON project", "Télécharger le projet JSON", "JSON-Projekt herunterladen"],
    ["Guardar canal (RX)", "Save channel (RX)", "Enregistrer le canal (RX)", "Kanal speichern (RX)"],
    ["TX nominal", "Nominal TX", "TX nominale", "Nominelles TX"],
    ["TX nominal MHz (no habilita TX)", "Nominal TX MHz (does not enable TX)", "TX nominale MHz (n’active pas TX)", "Nominelles TX MHz (aktiviert TX nicht)"],
    ["Talkgroup (0 = pendiente)", "Talkgroup (0 = pending)", "Talkgroup (0 = à définir)", "Talkgroup (0 = ausstehend)"],
    ["Perfil de destino", "Target profile", "Profil cible", "Zielprofil"],
    ["Compatibilidad y respaldo", "Compatibility and backup", "Compatibilité et sauvegarde", "Kompatibilität und Sicherung"],
    ["Preparador de codeplug para Espana", "Codeplug planner for Spain", "Préparateur de codeplug pour l’Espagne", "Codeplug-Planer für Spanien"],
    ["Leer guia y limites de AnyTone", "Read the AnyTone guide and limitations", "Lire le guide et les limites AnyTone", "AnyTone-Anleitung und Einschränkungen lesen"],
    ["1. Modelo y capacidades", "1. Model and capabilities", "1. Modèle et capacités", "1. Modell und Fähigkeiten"],
    ["2. Reutilizar bases existentes", "2. Reuse existing files", "2. Réutiliser les fichiers existants", "2. Vorhandene Dateien wiederverwenden"],
    ["3. Configurar canales", "3. Configure channels", "3. Configurer les canaux", "3. Kanäle konfigurieren"],
    ["4. Guardar proyecto", "4. Save project", "4. Enregistrer le projet", "4. Projekt speichern"],
    ["Canales locales por ubicacion", "Local channels by location", "Canaux locaux par position", "Lokale Kanäle nach Standort"],
    ["Radio de proximidad (km)", "Search radius (km)", "Rayon de proximité (km)", "Umkreis (km)"],
    ["Sin ubicacion. Puedes importar la lista completa sin filtro.", "No location. You can import the entire list without filtering.", "Aucune position. Vous pouvez importer la liste complète sans filtre.", "Kein Standort. Die vollständige Liste kann ungefiltert importiert werden."],
    ["Anadir los 16 PMR446 de la base comun (RX)", "Add the 16 PMR446 channels from the shared list (RX)", "Ajouter les 16 canaux PMR446 de la liste commune (RX)", "Die 16 PMR446-Kanäle der gemeinsamen Liste hinzufügen (RX)"],
    ["Anadir guardia aeronautica 121.500 MHz (solo RX)", "Add aviation emergency 121.500 MHz (RX only)", "Ajouter la fréquence de détresse aéronautique 121.500 MHz (RX uniquement)", "Flugnotfrequenz 121.500 MHz hinzufügen (nur RX)"],
    ["Descargar CSV de intercambio (no CPS nativo)", "Download interchange CSV (not native CPS)", "Télécharger le CSV d’échange (pas CPS natif)", "Austausch-CSV herunterladen (kein natives CPS-Format)"],
    ["OpenGD77 CPS: disponibilidad real en web", "OpenGD77 CPS: actual web capabilities", "OpenGD77 CPS : fonctions réellement disponibles sur le web", "OpenGD77 CPS: tatsächlicher Web-Funktionsumfang"],
    ["Esta web funciona en HTTPS sin instalar el servidor Node. No equivale al CPS completo. Chrome/Edge de escritorio y permiso USB/Serial son necesarios para acceder a una radio; algunos sistemas necesitan un controlador. Abrir el CPS externo no comparte nuestras protecciones.", "This site works over HTTPS without installing the Node server. It is not the full CPS. Desktop Chrome/Edge and USB/Serial permission are required to access a radio; some systems need a driver. The external CPS does not share our protections.", "Ce site fonctionne en HTTPS sans installer le serveur Node. Ce n’est pas le CPS complet. Chrome/Edge sur ordinateur et une autorisation USB/série sont requis ; certains systèmes nécessitent un pilote. Le CPS externe ne partage pas nos protections.", "Diese Website funktioniert über HTTPS ohne Node-Server-Installation. Sie ersetzt nicht das vollständige CPS. Desktop-Chrome/Edge und USB-/Seriell-Berechtigung sind erforderlich; manche Systeme benötigen einen Treiber. Das externe CPS übernimmt unseren Schutz nicht."],
    ["Abrir, guardar y editar codeplug estandar 128 KiB", "Open, save and edit standard 128 KiB codeplugs", "Ouvrir, enregistrer et modifier un codeplug standard de 128 KiB", "Standard-Codeplug mit 128 KiB öffnen, speichern und bearbeiten"],
    ["Disponible en navegador: canales FM/DMR, borrado y referencias de zonas/listas", "Available in browser: FM/DMR channels, deletion and zone/list references", "Disponible dans le navigateur : canaux FM/DMR, suppression et références de zones/listes", "Im Browser verfügbar: FM-/DMR-Kanäle, Löschen und Zonen-/Listenverweise"],
    ["Contactos privados RadioID", "RadioID private contacts", "Contacts privés RadioID", "Private RadioID-Kontakte"],
    ["Salas / grupos BrandMeister", "BrandMeister rooms / groups", "Salons / groupes BrandMeister", "BrandMeister-Räume / -Gruppen"],
    ["Repetidores RepeaterBook", "RepeaterBook repeaters", "Répéteurs RepeaterBook", "RepeaterBook-Relais"],
    ["Satelites / TLE / pases / Doppler", "Satellites / TLE / passes / Doppler", "Satellites / TLE / passages / Doppler", "Satelliten / TLE / Überflüge / Doppler"],
    ["Identificacion y respaldo automatico", "Identification and automatic backup", "Identification et sauvegarde automatique", "Identifikation und automatische Sicherung"],
    ["Respaldo del firmware MCU instalado", "Installed MCU firmware backup", "Sauvegarde du firmware MCU installé", "Sicherung der installierten MCU-Firmware"],
    ["Leer nuevamente, capturar pantalla, escribir, borrar o restaurar en radio", "Read again, capture screen, write, erase or restore on radio", "Relire, capturer l’écran, écrire, effacer ou restaurer sur la radio", "Erneut lesen, Bildschirm erfassen, schreiben, löschen oder im Gerät wiederherstellen"],
    ["Bloqueado sin respaldo integral persistido y verificado, tambien en PRO", "Blocked without a persisted, verified full backup, including in PRO mode", "Bloqué sans sauvegarde intégrale enregistrée et vérifiée, même en mode PRO", "Ohne dauerhaft gespeicherte und geprüfte Gesamtsicherung gesperrt, auch im PRO-Modus"],
    ["Antes de otras operaciones de radio: identificacion, calibracion y codeplug. La copia es parcial: falta firmware MCU original", "Before other radio operations: identification, calibration and codeplug. The backup is partial: original MCU firmware is missing", "Avant toute autre opération radio : identification, étalonnage et codeplug. Sauvegarde partielle : le firmware MCU original manque", "Vor anderen Geräteaktionen: Identifikation, Kalibrierung und Codeplug. Sicherung ist unvollständig: originale MCU-Firmware fehlt"],
    ["NO disponible con protocolo integral verificado por modelo. No se sustituye por firmware descargado ni por el codeplug", "NOT available with a complete protocol verified per model. Downloaded firmware or a codeplug is not a substitute", "NON disponible avec un protocole intégral vérifié par modèle. Un firmware téléchargé ou un codeplug ne le remplace pas", "NICHT mit einem pro Modell geprüften vollständigen Protokoll verfügbar. Heruntergeladene Firmware oder Codeplug sind kein Ersatz"],
    ["No implementado aqui; consultar CPS compatible. No se afirma paridad total", "Not implemented here; consult a compatible CPS. Full feature parity is not claimed", "Non implémenté ici ; consulter un CPS compatible. Aucune parité complète n’est revendiquée", "Hier nicht implementiert; kompatibles CPS verwenden. Keine vollständige Funktionsgleichheit zugesichert"],
    ["El firmware comercial de fabrica ya sustituido por OpenGD77 no puede recuperarse leyendo el firmware actualmente instalado. Conserva una copia previa de tu unidad. No se ha validado hardware OpenGD77 en esta sesion.", "Factory commercial firmware already replaced by OpenGD77 cannot be recovered by reading the currently installed firmware. Keep a prior backup of your own unit. OpenGD77 hardware has not been validated in this session.", "Le firmware commercial d’usine déjà remplacé par OpenGD77 ne peut pas être récupéré en lisant le firmware installé. Conservez une sauvegarde préalable de votre unité. Aucun matériel OpenGD77 n’a été validé dans cette session.", "Bereits durch OpenGD77 ersetzte Werksfirmware kann nicht durch Auslesen der aktuell installierten Firmware zurückgewonnen werden. Eine vorherige Sicherung des eigenen Geräts aufbewahren. In dieser Sitzung wurde keine OpenGD77-Hardware validiert."],
    ["Control en vivo OpenGD77", "OpenGD77 live control", "Contrôle en direct OpenGD77", "OpenGD77-Live-Steuerung"],
    ["Conectar solo lectura / en vivo (sin respaldo ni escritura)", "Connect read-only / live (no backup, no writing)", "Connecter en lecture seule / en direct (sans sauvegarde ni écriture)", "Nur lesend / live verbinden (ohne Sicherung und ohne Schreiben)"],
    ["OpenGD77 no ofrece CAT de sintonia por USB: el firmware solo expone memoria, pantalla, reloj y ordenes CPS. Por eso no hay frecuencia, Doppler desde el PC, canal ni PTT remotos; la radio calcula el Doppler en su menu Satelite. Estas acciones solo leen RAM de pantalla o ajustan el reloj, nunca la Flash.", "OpenGD77 offers no tuning CAT over USB: the firmware only exposes memory, screen, clock and CPS commands. That is why there is no remote frequency, PC-side Doppler, channel or PTT; the radio computes Doppler in its Satellite menu. These actions only read screen RAM or set the clock, never the Flash.", "OpenGD77 n'offre pas de CAT d'accord par USB : le firmware n'expose que la mémoire, l'écran, l'horloge et les commandes CPS. Il n'y a donc ni fréquence, ni Doppler depuis le PC, ni canal, ni PTT à distance ; la radio calcule le Doppler dans son menu Satellite. Ces actions lisent seulement la RAM d'écran ou règlent l'horloge, jamais la Flash.", "OpenGD77 bietet kein Abstimm-CAT über USB: Die Firmware stellt nur Speicher, Bildschirm, Uhr und CPS-Befehle bereit. Daher gibt es keine ferngesteuerte Frequenz, keinen Doppler vom PC, keinen Kanal und kein PTT; das Funkgerät berechnet den Doppler in seinem Satellitenmenü. Diese Aktionen lesen nur den Bildschirm-RAM oder stellen die Uhr, nie den Flash."],
    ["Capturar pantalla", "Capture screen", "Capturer l'écran", "Bildschirm erfassen"],
    ["Sincronizar reloj UTC", "Sync UTC clock", "Synchroniser l'horloge UTC", "UTC-Uhr synchronisieren"],
    ["Comprobar enlace", "Check link", "Vérifier la liaison", "Verbindung prüfen"],
    ["Refrescar la pantalla cada 2 s mientras este conectada", "Refresh the screen every 2 s while connected", "Rafraîchir l'écran toutes les 2 s pendant la connexion", "Bildschirm alle 2 s aktualisieren, solange verbunden"],
    ["Pantalla de la radio OpenGD77", "OpenGD77 radio screen", "Écran de la radio OpenGD77", "Bildschirm des OpenGD77-Funkgeräts"],
    ["Sin conexión en vivo.", "No live connection.", "Aucune connexion en direct.", "Keine Live-Verbindung."],
    ["Funciones de radio por USB para el modelo detectado", "Radio functions over USB for the detected model", "Fonctions radio par USB pour le modèle détecté", "Funkfunktionen über USB für das erkannte Modell"],
    ["Motivo", "Reason", "Raison", "Grund"],
    ["Conecta para ver el modelo detectado. La matriz completa por modelo esta en la ayuda OpenGD77.", "Connect to see the detected model. The full per-model matrix is in the OpenGD77 help.", "Connectez-vous pour voir le modèle détecté. La matrice complète par modèle se trouve dans l'aide OpenGD77.", "Verbinde dich, um das erkannte Modell zu sehen. Die vollständige Matrix je Modell steht in der OpenGD77-Hilfe."],
    ["Capturar pantalla OpenGD77", "Capture OpenGD77 screen", "Capturer l'écran OpenGD77", "OpenGD77-Bildschirm erfassen"],
    ["Sincronizar reloj OpenGD77", "Sync OpenGD77 clock", "Synchroniser l'horloge OpenGD77", "OpenGD77-Uhr synchronisieren"],
    ["Comprobar enlace OpenGD77", "Check OpenGD77 link", "Vérifier la liaison OpenGD77", "OpenGD77-Verbindung prüfen"],
    ["Conectar OpenGD77 solo lectura / en vivo", "Connect OpenGD77 read-only / live", "Connecter OpenGD77 en lecture seule / en direct", "OpenGD77 nur lesend / live verbinden"],
    ["Soportado", "Supported", "Pris en charge", "Unterstützt"],
    ["No soportado", "Not supported", "Non pris en charge", "Nicht unterstützt"],
    ["Fijar y leer frecuencia RX/TX", "Set and read RX/TX frequency", "Régler et lire la fréquence RX/TX", "RX/TX-Frequenz setzen und lesen"],
    ["Doppler satelite desde el PC o el movil", "Satellite Doppler from the PC or phone", "Doppler satellite depuis le PC ou le mobile", "Satelliten-Doppler vom PC oder Handy"],
    ["Modo y seleccion de canal", "Mode and channel selection", "Mode et sélection de canal", "Betriebsart und Kanalwahl"],
    ["PTT remoto", "Remote PTT", "PTT à distance", "Fern-PTT"],
    ["Identificacion y estado (modelo, firmware, Flash)", "Identification and status (model, firmware, Flash)", "Identification et état (modèle, firmware, Flash)", "Kennung und Status (Modell, Firmware, Flash)"],
    ["Pantalla en vivo", "Live screen", "Écran en direct", "Live-Bildschirm"],
    ["Sincronizar reloj UTC (predicciones y Doppler internos)", "Sync UTC clock (built-in predictions and Doppler)", "Synchroniser l'horloge UTC (prédictions et Doppler internes)", "UTC-Uhr synchronisieren (interne Vorhersagen und Doppler)"],
    ["Leer y editar codeplug (archivo local)", "Read and edit codeplug (local file)", "Lire et modifier le codeplug (fichier local)", "Codeplug lesen und bearbeiten (lokale Datei)"],
    ["Cargar keps de satelites", "Upload satellite keps", "Charger les keps des satellites", "Satelliten-Keps laden"],
    ["El protocolo USB de OpenGD77 no tiene ordenes de sintonia, modo, canal ni PTT.", "OpenGD77's USB protocol has no tuning, mode, channel or PTT commands.", "Le protocole USB d'OpenGD77 n'a aucune commande d'accord, de mode, de canal ni de PTT.", "Das USB-Protokoll von OpenGD77 hat keine Befehle für Abstimmung, Betriebsart, Kanal oder PTT."],
    ["El protocolo USB de OpenGD77 no tiene ordenes de sintonia, modo, canal ni PTT. El Doppler lo calcula la propia radio (menu Satelite) con keps y hora.", "OpenGD77's USB protocol has no tuning, mode, channel or PTT commands. The radio computes Doppler itself (Satellite menu) from keps and time.", "Le protocole USB d'OpenGD77 n'a aucune commande d'accord, de mode, de canal ni de PTT. La radio calcule elle-même le Doppler (menu Satellite) à partir des keps et de l'heure.", "Das USB-Protokoll von OpenGD77 hat keine Befehle für Abstimmung, Betriebsart, Kanal oder PTT. Das Funkgerät berechnet den Doppler selbst (Satellitenmenü) aus Keps und Uhrzeit."],
    ["El protocolo USB de OpenGD77 no tiene ordenes de sintonia, modo, canal ni PTT. No se simula con hotspot MMDVM (solo DMR digital).", "OpenGD77's USB protocol has no tuning, mode, channel or PTT commands. It is not emulated with the MMDVM hotspot (digital DMR only).", "Le protocole USB d'OpenGD77 n'a aucune commande d'accord, de mode, de canal ni de PTT. Il n'est pas émulé avec le hotspot MMDVM (DMR numérique uniquement).", "Das USB-Protokoll von OpenGD77 hat keine Befehle für Abstimmung, Betriebsart, Kanal oder PTT. Es wird nicht über den MMDVM-Hotspot nachgebildet (nur digitales DMR)."],
    ["Formato de keps en Flash no publicado; usa el CPS oficial OpenGD77.", "Keps Flash format is not published; use the official OpenGD77 CPS.", "Format des keps en Flash non publié ; utilisez le CPS officiel OpenGD77.", "Keps-Flash-Format nicht veröffentlicht; nutze das offizielle OpenGD77-CPS."],
    ["Sin pantalla ni teclado.", "No screen or keypad.", "Ni écran ni clavier.", "Kein Bildschirm und keine Tastatur."],
    ["Familia SERIAL: pantalla y reloj no verificados en el codigo fuente.", "SERIAL family: screen and clock not verified in the source code.", "Famille SERIAL : écran et horloge non vérifiés dans le code source.", "SERIAL-Familie: Bildschirm und Uhr im Quellcode nicht verifiziert."]
  ];
  entries.push(...`
Visor en directo Quansheng|Quansheng live viewer|Visualisation Quansheng en direct|Quansheng-Liveanzeige
Conecta la radio para iniciar el visor. Requiere K5Viewer habilitado en el firmware.|Connect the radio to start the viewer. K5Viewer must be enabled in the firmware.|Connectez la radio pour démarrer la visualisation. K5Viewer doit être activé dans le firmware.|Gerät verbinden, um die Anzeige zu starten. K5Viewer muss in der Firmware aktiviert sein.
Iniciar visor y registro RF|Start viewer and RF log|Démarrer la visualisation et le journal RF|Anzeige und RF-Protokoll starten
Pausar visor|Pause viewer|Mettre la visualisation en pause|Anzeige pausieren
Guardar captura PNG|Save PNG screenshot|Enregistrer la capture PNG|PNG-Bildschirmaufnahme speichern
Solicitar reinicio y desconectar|Request restart and disconnect|Demander un redémarrage et déconnecter|Neustart anfordern und trennen
Teclado remoto|Remote keypad|Clavier distant|Fernbedienungstastatur
Habilitar teclado remoto conscientemente|Explicitly enable remote keypad|Activer délibérément le clavier distant|Fernbedienungstastatur bewusst aktivieren
Pulsacion larga|Long press|Appui long|Langer Tastendruck
Teclado bloqueado. No se envian teclas automaticamente.|Keypad locked. No keys are sent automatically.|Clavier verrouillé. Aucune touche n’est envoyée automatiquement.|Tastatur gesperrt. Es werden keine Tasten automatisch gesendet.
Registro RF de la radio|Radio RF log|Journal RF de la radio|RF-Protokoll des Geräts
Exportar registro RF CSV|Export RF log CSV|Exporter le journal RF en CSV|RF-Protokoll als CSV exportieren
Secuencia|Sequence|Séquence|Sequenz
Evento|Event|Événement|Ereignis
Duracion (s)|Duration (s)|Durée (s)|Dauer (s)
Memoria|Memory|Mémoire|Speicher
Filtrar nombre de memoria o frecuencia MHz|Filter memory name or frequency MHz|Filtrer par nom de mémoire ou fréquence MHz|Nach Speichername oder Frequenz MHz filtern
Todos|All|Tous|Alle
Encendido|Power on|Mise sous tension|Einschalten
Exportar seleccion CSV|Export selection as CSV|Exporter la sélection en CSV|Auswahl als CSV exportieren
Exportar registro JSON|Export log as JSON|Exporter le journal en JSON|Protokoll als JSON exportieren
Sin seleccion. Los filtros no borran el historial recibido.|No selection. Filters do not erase received history.|Aucune sélection. Les filtres n’effacent pas l’historique reçu.|Keine Auswahl. Filter löschen den empfangenen Verlauf nicht.
Herramientas propias Bricohams|Native Bricohams tools|Outils natifs Bricohams|Eigene Bricohams-Werkzeuge
Conectar solo lectura / CAT (sin escritura persistente)|Connect read-only / CAT (no persistent writes)|Connecter en lecture seule / CAT (sans écriture persistante)|Nur lesend / CAT verbinden (kein dauerhaftes Schreiben)
He arrancado la imagen Bricohams Satelites con CAT v1 y he habilitado SAT RX con 8 (no F4HWN original).|I have booted the Bricohams Satellites image with CAT v1 and enabled SAT RX with 8 (not original F4HWN).|J’ai démarré l’image Bricohams Satellites avec CAT v1 et activé SAT RX avec 8 (pas F4HWN original).|Ich habe das Bricohams-Satellitenabbild mit CAT v1 gestartet und SAT RX mit 8 aktiviert (nicht das originale F4HWN).
Frecuencia RX en MHz (136-174 o 400-470, resolucion 10 Hz)|RX frequency in MHz (136–174 or 400–470, 10 Hz resolution)|Fréquence RX en MHz (136–174 ou 400–470, résolution de 10 Hz)|RX-Frequenz in MHz (136–174 oder 400–470, Auflösung 10 Hz)
Consultar CAT|Query CAT|Interroger CAT|CAT abfragen
Sintonizar RX (3 s)|Tune RX (3 s)|Régler RX (3 s)|RX abstimmen (3 s)
Volver a RX nominal|Return to nominal RX|Revenir à RX nominale|Zu nominellem RX zurückkehren
CAT no consultado. La confirmacion es software, no una medida de frecuencia RF.|CAT not queried. Confirmation is from software, not an RF frequency measurement.|CAT non interrogé. La confirmation est logicielle, pas une mesure de fréquence RF.|CAT nicht abgefragt. Die Bestätigung erfolgt durch Software, nicht durch eine RF-Frequenzmessung.
Estadisticas ARDF Bricohams Beta|Bricohams Beta ARDF statistics|Statistiques ARDF Bricohams Bêta|Bricohams-Beta-ARDF-Statistik
Consultar y descargar estadisticas ARDF|Query and download ARDF statistics|Consulter et télécharger les statistiques ARDF|ARDF-Statistik abfragen und herunterladen
Presets de Espectro Bricohams Beta|Bricohams Beta Spectrum presets|Préréglages Spectre Bricohams Bêta|Bricohams-Beta-Spektrum-Voreinstellungen
Archivo de presets BHSP v1 (208 bytes)|BHSP v1 preset file (208 bytes)|Fichier de préréglages BHSP v1 (208 octets)|BHSP-v1-Voreinstellungsdatei (208 Bytes)
Exportar presets RAM a archivo|Export RAM presets to file|Exporter les préréglages RAM vers un fichier|RAM-Voreinstellungen in Datei exportieren
Importar archivo a RAM (reemplaza tabla)|Import file to RAM (replaces table)|Importer le fichier en RAM (remplace la table)|Datei in RAM importieren (ersetzt Tabelle)
Firmware Slots / Multiconfig|Firmware slots / Multiconfig|Slots firmware / Multiconfig|Firmware-Slots / Multiconfig
Consultar slots|Query slots|Consulter les slots|Slots abfragen
Slot / banco de destino (Main protegido)|Destination slot / bank (Main protected)|Slot / banque cible (Main protégé)|Zielslot / Zielbank (Main geschützt)
Imagen F4HWN estable v6.x (maximo 118 KiB)|Stable F4HWN v6.x image (maximum 118 KiB)|Image F4HWN stable v6.x (maximum 118 KiB)|Stabiles F4HWN-v6.x-Abbild (maximal 118 KiB)
Biblioteca local: selecciona tu carpeta Multiboot (no se sube a ningun servidor)|Local library: select your Multiboot folder (not uploaded to any server)|Bibliothèque locale : sélectionnez votre dossier Multiboot (aucun envoi vers un serveur)|Lokale Bibliothek: Multiboot-Ordner auswählen (kein Upload an einen Server)
Imagen de la biblioteca|Library image|Image de la bibliothèque|Abbild aus der Bibliothek
Selecciona primero una carpeta|Select a folder first|Sélectionnez d’abord un dossier|Zuerst einen Ordner auswählen
Preparar imagen local (sin escribir)|Prepare local image (no writing)|Préparer l’image locale (sans écrire)|Lokales Abbild vorbereiten (ohne Schreiben)
Nombre (ASCII, maximo 15 caracteres)|Name (ASCII, maximum 15 characters)|Nom (ASCII, 15 caractères maximum)|Name (ASCII, maximal 15 Zeichen)
Instalar y verificar CRC|Install and verify CRC|Installer et vérifier le CRC|Installieren und CRC prüfen
Borrar firmware del slot|Erase slot firmware|Effacer le firmware du slot|Slot-Firmware löschen
Restablecer banco CFG|Reset CFG bank|Réinitialiser la banque CFG|CFG-Bank zurücksetzen
Apps de F4HWN Labs|F4HWN Labs apps|Applications F4HWN Labs|F4HWN-Labs-Apps
Descarga los|Download the|Téléchargez les|Lade die
de tu version en|for your version from|de votre version depuis|deiner Version aus
o de una compilacion a medida.|or from a custom build.|ou depuis une compilation personnalisée.|oder aus einem angepassten Build.
Consultar apps|Query apps|Consulter les applications|Apps abfragen
Hueco|Position|Emplacement|Platz
API min.|Min. API|API min.|Min. API
Archivo .app (cabecera FAP1, codigo maximo 4 KiB)|.app file (FAP1 header, maximum code size 4 KiB)|Fichier .app (en-tête FAP1, code de 4 KiB maximum)|.app-Datei (FAP1-Header, Code maximal 4 KiB)
Ningun archivo cargado.|No file loaded.|Aucun fichier chargé.|Keine Datei geladen.
Hueco de destino|Destination position|Emplacement cible|Zielplatz
Consulta las apps primero|Query apps first|Consultez d’abord les applications|Zuerst Apps abfragen
Instalar app y verificar|Install app and verify|Installer l’application et vérifier|App installieren und prüfen
Borrar app del hueco|Erase app from position|Effacer l’application de l’emplacement|App vom Platz löschen
Exportar app del hueco|Export app from position|Exporter l’application de l’emplacement|App vom Platz exportieren
Destino vacio para mover / reordenar|Empty destination for moving / reordering|Destination vide pour déplacer / réordonner|Leeres Ziel zum Verschieben / Neuordnen
Mover app al hueco vacio|Move app to empty position|Déplacer l’application vers l’emplacement vide|App auf leeren Platz verschieben
Borrar todas las apps|Erase all apps|Effacer toutes les applications|Alle Apps löschen
Canales Quansheng - Beta|Quansheng channels - Beta|Canaux Quansheng - Bêta|Quansheng-Kanäle - Beta
Leer canales del banco activo|Read channels from active bank|Lire les canaux de la banque active|Kanäle der aktiven Bank lesen
Guardar configuracion local|Save local configuration|Enregistrer la configuration locale|Lokale Konfiguration speichern
Escribir y releer canales (Beta)|Write and read back channels (Beta)|Écrire et relire les canaux (Bêta)|Kanäle schreiben und erneut lesen (Beta)
Backup / Restore de canales|Channel backup / restore|Sauvegarde / restauration des canaux|Kanalsicherung / -wiederherstellung
Backup del banco activo|Back up active bank|Sauvegarder la banque active|Aktive Bank sichern
Restore: abrir copia de canales|Restore: open channel backup|Restaurer : ouvrir la sauvegarde des canaux|Wiederherstellen: Kanalsicherung öffnen
Sin backup de canales en esta vista.|No channel backup in this view.|Aucune sauvegarde de canaux dans cette vue.|Keine Kanalsicherung in dieser Ansicht.
Abrir configuracion logica F4HWN v6-v8 de 41344 bytes (no firmware, Flash completa ni calibracion)|Open 41344-byte F4HWN v6-v8 logical configuration (not firmware, full Flash or calibration)|Ouvrir une configuration logique F4HWN v6-v8 de 41344 octets (ni firmware, ni Flash complète, ni étalonnage)|Logische F4HWN-v6-v8-Konfiguration mit 41344 Bytes öffnen (keine Firmware, Gesamt-Flash oder Kalibrierung)
Editar canal Quansheng|Edit Quansheng channel|Modifier le canal Quansheng|Quansheng-Kanal bearbeiten
Nombre ASCII (maximo 10 caracteres)|ASCII name (maximum 10 characters)|Nom ASCII (10 caractères maximum)|ASCII-Name (maximal 10 Zeichen)
TX nominal MHz (editar activa el bloqueo TX)|Nominal TX MHz (editing enables TX lock)|TX nominale MHz (modifier active le blocage TX)|Nominelles TX MHz (Bearbeitung aktiviert TX-Sperre)
Lista de escaneo (0 ninguna, 1-24, 25 todas)|Scan list (0 none, 1–24, 25 all)|Liste de balayage (0 aucune, 1–24, 25 toutes)|Scanliste (0 keine, 1–24, 25 alle)
Aplicar al archivo local|Apply to local file|Appliquer au fichier local|Auf lokale Datei anwenden
Lee o abre una configuracion para ver los canales.|Read or open a configuration to view channels.|Lisez ou ouvrez une configuration pour voir les canaux.|Konfiguration lesen oder öffnen, um Kanäle anzuzeigen.
Seleccionar todos los canales del archivo|Select all channels in file|Sélectionner tous les canaux du fichier|Alle Kanäle der Datei auswählen
Asignar seleccion a lista (0 ninguna, 1-24, 25 todas)|Assign selection to list (0 none, 1–24, 25 all)|Affecter la sélection à une liste (0 aucune, 1–24, 25 toutes)|Auswahl einer Liste zuordnen (0 keine, 1–24, 25 alle)
Aplicar lista al archivo local|Apply list to local file|Appliquer la liste au fichier local|Liste auf lokale Datei anwenden
TX nominal MHz|Nominal TX MHz|TX nominale MHz|Nominelles TX MHz
TX bloqueada|TX locked|TX bloquée|TX gesperrt
Escaneo|Scan|Balayage|Suchlauf
Archivo local|Local file|Fichier local|Lokale Datei
Codeplug OpenGD77|OpenGD77 codeplug|Codeplug OpenGD77|OpenGD77-Codeplug
Leer codeplug|Read codeplug|Lire le codeplug|Codeplug lesen
Escribir codeplug|Write codeplug|Écrire le codeplug|Codeplug schreiben
Guardar binario 128 KiB|Save 128 KiB binary|Enregistrer le binaire 128 KiB|128-KiB-Binärdatei speichern
Abrir codeplug binario de 128 KiB (no JSON del CPS ni firmware)|Open 128 KiB binary codeplug (not CPS JSON or firmware)|Ouvrir un codeplug binaire de 128 KiB (ni JSON CPS, ni firmware)|128-KiB-Binärcodeplug öffnen (kein CPS-JSON oder Firmware)
Editar canal existente|Edit existing channel|Modifier un canal existant|Vorhandenen Kanal bearbeiten
Nombre ASCII|ASCII name|Nom ASCII|ASCII-Name
Solo recepcion (TX deshabilitada)|Receive only (TX disabled)|Réception seule (TX désactivée)|Nur Empfang (TX deaktiviert)
Codeplug: contactos, repetidores y SAT|Codeplug: contacts, repeaters and SAT|Codeplug : contacts, répéteurs et SAT|Codeplug: Kontakte, Relais und SAT
. Comprueba bandas, permisos, tonos y parametros antes de transmitir.|. Check bands, permissions, tones and parameters before transmitting.|. Vérifiez les bandes, autorisations, tonalités et paramètres avant d’émettre.|. Vor dem Senden Bänder, Berechtigungen, Töne und Parameter prüfen.
Plantillas Murcia: aeropuertos, frecuencias aereas y radiodifusion FM|Murcia templates: airports, airband and FM broadcast|Modèles de Murcie : aéroports, fréquences aéronautiques et radiodiffusion FM|Murcia-Vorlagen: Flughäfen, Flugfunk und UKW-Rundfunk
Descargar aeropuertos y guardia AM (JSON)|Download airports and AM emergency frequency (JSON)|Télécharger les aéroports et la fréquence de détresse AM (JSON)|Flughäfen und AM-Notfrequenz herunterladen (JSON)
Descargar FM Murcia (JSON)|Download Murcia FM (JSON)|Télécharger FM Murcie (JSON)|FM Murcia herunterladen (JSON)
Plantilla / servicio|Template / service|Modèle / service|Vorlage / Dienst
Designador|Designator|Désignateur|Kennung
Modo RX|RX mode|Mode RX|RX-Modus
Configurar API RepeaterBook (version instalada)|Configure RepeaterBook API (installed version)|Configurer l’API RepeaterBook (version installée)|RepeaterBook-API konfigurieren (installierte Version)
Token individual rbuapp_|Individual rbuapp_ token|Jeton individuel rbuapp_|Individuelles rbuapp_-Token
User-Agent aprobado, con correo de contacto|Approved User-Agent with contact email|User-Agent approuvé avec courriel de contact|Genehmigter User-Agent mit Kontakt-E-Mail
Dispongo de aprobacion para esta aplicacion y token|I have approval for this application and token|Je dispose d’une approbation pour cette application et ce jeton|Ich habe die Genehmigung für diese Anwendung und dieses Token
Aplicar configuracion local de esta sesion|Apply local settings for this session|Appliquer la configuration locale de cette session|Lokale Einstellungen dieser Sitzung anwenden
Solicitar aprobacion de RepeaterBook|Request RepeaterBook approval|Demander l’approbation de RepeaterBook|RepeaterBook-Genehmigung anfordern
Modo de repetidores|Repeater mode|Mode des répéteurs|Relaismodus
FM analogica|Analog FM|FM analogique|Analoges FM
DMR (requiere plantilla DMR)|DMR (requires a DMR template)|DMR (nécessite un modèle DMR)|DMR (erfordert DMR-Vorlage)
Banda de recepcion compatible con tu equipo|Receive band supported by your radio|Bande de réception compatible avec votre radio|Vom Gerät unterstütztes Empfangsband
VHF y UHF (verificar hardware)|VHF and UHF (verify hardware)|VHF et UHF (vérifier le matériel)|VHF und UHF (Hardware prüfen)
Solo VHF|VHF only|VHF uniquement|Nur VHF
Solo UHF|UHF only|UHF uniquement|Nur UHF
ID de estado/provincia RepeaterBook (EE.UU./Canada/Mexico)|RepeaterBook state/province ID (US/Canada/Mexico)|ID d’état/province RepeaterBook (États-Unis/Canada/Mexique)|RepeaterBook-Bundesland-/Provinz-ID (USA/Kanada/Mexiko)
Tengo autorizacion para usar estos datos de RepeaterBook en la programacion personal de mi radio.|I am authorized to use this RepeaterBook data for programming my own radio.|Je suis autorisé à utiliser ces données RepeaterBook pour programmer ma radio personnelle.|Ich bin berechtigt, diese RepeaterBook-Daten zur Programmierung meines eigenen Geräts zu verwenden.
Consultar RepeaterBook autorizado|Query authorized RepeaterBook data|Consulter RepeaterBook avec autorisation|Genehmigte RepeaterBook-Abfrage
Comprobar configuracion de acceso|Check access settings|Vérifier la configuration d’accès|Zugriffseinstellungen prüfen
Importar repetidores: JSON RepeaterBook autorizado o CSV CHIRP / OpenGD77 (max. 8 MiB)|Import repeaters: authorized RepeaterBook JSON or CHIRP / OpenGD77 CSV (max. 8 MiB)|Importer des répéteurs : JSON RepeaterBook autorisé ou CSV CHIRP / OpenGD77 (max. 8 MiB)|Relais importieren: genehmigtes RepeaterBook-JSON oder CHIRP-/OpenGD77-CSV (max. 8 MiB)
Preparar 3 repetidores Bricohams Murcia|Prepare 3 Bricohams Murcia repeaters|Préparer 3 répéteurs Bricohams de Murcie|3 Bricohams-Murcia-Relais vorbereiten
Descargar fichero preconfigurado CHIRP CSV|Download preconfigured CHIRP CSV file|Télécharger le fichier CHIRP CSV préconfiguré|Vorkonfigurierte CHIRP-CSV-Datei herunterladen
Version instalada para consulta API|Installed version for API queries|Version installée pour les requêtes API|Installierte Version für API-Abfragen
Sin consultas. El token individual se configura solo en el entorno del servidor.|No queries. The individual token is configured only in the server environment.|Aucune requête. Le jeton individuel se configure uniquement sur le serveur.|Keine Abfragen. Das individuelle Token wird nur in der Serverumgebung konfiguriert.
Anadir seleccion a canales preparados|Add selection to staged channels|Ajouter la sélection aux canaux préparés|Auswahl zu vorbereiteten Kanälen hinzufügen
Modo / tono|Mode / tone|Mode / tonalité|Modus / Ton
Modulacion indicada|Listed modulation|Modulation indiquée|Angegebene Modulation
Disponible para importar|Available for import|Disponible à l’importation|Für Import verfügbar
Descarga de contactos y grupos DMR|Download DMR contacts and groups|Téléchargement de contacts et groupes DMR|DMR-Kontakte und -Gruppen herunterladen
Maximo de paginas RadioID (1-10, pais y region de arriba)|Maximum RadioID pages (1–10, country and region above)|Nombre maximum de pages RadioID (1–10, pays et région ci-dessus)|Maximale RadioID-Seiten (1–10, Land und Region oben)
Descargar e importar contactos RadioID|Download and import RadioID contacts|Télécharger et importer les contacts RadioID|RadioID-Kontakte herunterladen und importieren
Salas / grupos BrandMeister: prefijo TG (214 para Espana)|BrandMeister rooms / groups: TG prefix (214 for Spain)|Salons / groupes BrandMeister : préfixe TG (214 pour l’Espagne)|BrandMeister-Räume / -Gruppen: TG-Präfix (214 für Spanien)
Descargar e importar grupos BrandMeister|Download and import BrandMeister groups|Télécharger et importer les groupes BrandMeister|BrandMeister-Gruppen herunterladen und importieren
Buscar contactos RadioID|Search RadioID contacts|Rechercher des contacts RadioID|RadioID-Kontakte suchen
Pagina anterior|Previous page|Page précédente|Vorherige Seite
Pagina siguiente|Next page|Page suivante|Nächste Seite
Seleccionar pagina visible|Select visible page|Sélectionner la page visible|Sichtbare Seite auswählen
Descargar user.csv en radioid.net ↗|Download user.csv from radioid.net ↗|Télécharger user.csv sur radioid.net ↗|user.csv von radioid.net herunterladen ↗
Cargar user.csv (max. 100 MiB; se filtra por el pais y la zona de arriba, max. 5000 contactos)|Load user.csv (max. 100 MiB; filtered by country and region above, max. 5000 contacts)|Charger user.csv (max. 100 MiB ; filtré selon le pays et la région ci-dessus, max. 5000 contacts)|user.csv laden (max. 100 MiB; Filter nach Land und Region oben, max. 5000 Kontakte)
Mi perfil (solo en este navegador, nunca se envía)|My profile (only in this browser, never sent)|Mon profil (uniquement dans ce navigateur, jamais envoyé)|Mein Profil (nur in diesem Browser, wird nie gesendet)
Indicativo|Call sign|Indicatif|Rufzeichen
ID DMR (7 digitos)|DMR ID (7 digits)|ID DMR (7 chiffres)|DMR-ID (7 Ziffern)
Guardar perfil|Save profile|Enregistrer le profil|Profil speichern
Borrar perfil|Delete profile|Supprimer le profil|Profil löschen
Sin consulta.|No query.|Aucune requête.|Keine Abfrage.
Pais / zona|Country / region|Pays / région|Land / Region
Anadir seleccion al codeplug local abierto|Add selection to open local codeplug|Ajouter la sélection au codeplug local ouvert|Auswahl zum geöffneten lokalen Codeplug hinzufügen
Guardar seleccion de contactos JSON|Save contact selection as JSON|Enregistrer la sélection de contacts en JSON|Kontaktauswahl als JSON speichern
Vaciar seleccion de contactos|Clear contact selection|Vider la sélection de contacts|Kontaktauswahl leeren
0 contactos seleccionados.|0 contacts selected.|0 contact sélectionné.|0 Kontakte ausgewählt.
Elegir satelite (NORAD conocido, comprobar estado operativo)|Choose satellite (known NORAD, check operational status)|Choisir un satellite (NORAD connu, vérifier l’état opérationnel)|Satellit wählen (bekannte NORAD-ID, Betriebsstatus prüfen)
Otro NORAD / seleccion manual|Other NORAD / manual selection|Autre NORAD / sélection manuelle|Andere NORAD-ID / manuelle Auswahl
NORAD del satelite|Satellite NORAD ID|NORAD du satellite|NORAD-ID des Satelliten
Proveedor orbital|Orbital data provider|Fournisseur de données orbitales|Anbieter orbitaler Daten
Actualizar elementos orbitales|Update orbital elements|Actualiser les éléments orbitaux|Bahnelemente aktualisieren
Consultar frecuencias SatNOGS|Query SatNOGS frequencies|Consulter les fréquences SatNOGS|SatNOGS-Frequenzen abfragen
Sin elementos orbitales.|No orbital elements.|Aucun élément orbital.|Keine Bahnelemente.
Frecuencia puntual FM de recepcion (solo VHF/UHF)|Single receive FM frequency (VHF/UHF only)|Fréquence FM de réception unique (VHF/UHF uniquement)|Einzelne FM-Empfangsfrequenz (nur VHF/UHF)
Consulta las frecuencias|Query frequencies|Consultez les fréquences|Frequenzen abfragen
No se han consultado frecuencias.|Frequencies have not been queried.|Aucune fréquence consultée.|Keine Frequenzen abgefragt.
Preparar canal SAT FM solo RX|Prepare RX-only FM SAT channel|Préparer un canal SAT FM en réception seule|FM-SAT-Kanal nur für RX vorbereiten
Cargar satelite en lista SAT del codeplug local|Load satellite into local codeplug SAT list|Charger le satellite dans la liste SAT du codeplug local|Satellit in SAT-Liste des lokalen Codeplugs laden
Ver satelites del codeplug|View codeplug satellites|Voir les satellites du codeplug|Codeplug-Satelliten anzeigen
Latitud (-90 a 90)|Latitude (−90 to 90)|Latitude (−90 à 90)|Breitengrad (−90 bis 90)
Longitud (-180 a 180)|Longitude (−180 to 180)|Longitude (−180 à 180)|Längengrad (−180 bis 180)
Altitud del observador, metros (-500 a 9000)|Observer altitude, meters (−500 to 9000)|Altitude de l’observateur, mètres (−500 à 9000)|Beobachterhöhe, Meter (−500 bis 9000)
Proximas horas|Next hours|Prochaines heures|Nächste Stunden
Elevacion minima (grados)|Minimum elevation (degrees)|Élévation minimale (degrés)|Minimale Elevation (Grad)
Autorizo usar mi posicion para calcular pases localmente. Si exporto el plan, incluira esa posicion.|I authorize using my location to calculate passes locally. Exporting the plan will include that location.|J’autorise l’utilisation de ma position pour calculer les passages localement. Le plan exporté inclura cette position.|Ich erlaube die Nutzung meines Standorts zur lokalen Überflugberechnung. Ein exportierter Plan enthält diesen Standort.
Usar mi ubicacion (pedir permiso)|Use my location (request permission)|Utiliser ma position (demander l’autorisation)|Meinen Standort verwenden (Berechtigung anfordern)
Calcular proximos pases|Calculate upcoming passes|Calculer les prochains passages|Nächste Überflüge berechnen
Guardar plan de pases JSON|Save pass plan as JSON|Enregistrer le plan de passages en JSON|Überflugplan als JSON speichern
Guardar TLE para herramienta compatible|Save TLE for compatible tool|Enregistrer les TLE pour un outil compatible|TLE für kompatibles Werkzeug speichern
Reabrir plan de pases JSON guardado (incluye posicion; recalcula horarios actuales)|Reopen saved JSON pass plan (includes location; recalculates current times)|Rouvrir un plan de passages JSON enregistré (inclut la position ; recalcule les horaires actuels)|Gespeicherten JSON-Überflugplan öffnen (enthält Standort; berechnet aktuelle Zeiten neu)
Inicio UTC|Start UTC|Début UTC|Beginn UTC
Maximo UTC|Peak UTC|Maximum UTC|Maximum UTC
Fin UTC|End UTC|Fin UTC|Ende UTC
Elevacion max.|Max. elevation|Élévation max.|Max. Elevation
Azimut inicio / fin|Start / end azimuth|Azimut début / fin|Azimut Beginn / Ende
Pase para canales Doppler|Pass for Doppler channels|Passage pour les canaux Doppler|Überflug für Doppler-Kanäle
Calcula los pases primero|Calculate passes first|Calculez d’abord les passages|Zuerst Überflüge berechnen
Canales por pase (1 a 10)|Channels per pass (1 to 10)|Canaux par passage (1 à 10)|Kanäle pro Überflug (1 bis 10)
Preparar canales con Doppler corregido (solo RX)|Prepare Doppler-corrected channels (RX only)|Préparer les canaux corrigés du Doppler (RX uniquement)|Dopplerkorrigierte Kanäle vorbereiten (nur RX)
Cargar SAT / Doppler preparados en configuracion Quansheng|Load prepared SAT / Doppler into Quansheng configuration|Charger SAT / Doppler préparés dans la configuration Quansheng|Vorbereitete SAT-/Doppler-Daten in Quansheng-Konfiguration laden
Seguimiento CAT RX Bricohams Beta|Bricohams Beta CAT RX tracking|Suivi CAT RX Bricohams Bêta|Bricohams-Beta-CAT-RX-Nachführung
Seguir pase seleccionado por CAT RX|Track selected pass using CAT RX|Suivre le passage sélectionné par CAT RX|Ausgewählten Überflug über CAT RX nachführen
Canales preparados (sin escribir en la radio)|Staged channels (no writing to radio)|Canaux préparés (sans écriture sur la radio)|Vorbereitete Kanäle (kein Schreiben ins Gerät)
Preparar PMR446 analogicos 1-16 (solo RX)|Prepare analog PMR446 1–16 (RX only)|Préparer PMR446 analogique 1–16 (RX uniquement)|Analoge PMR446 1–16 vorbereiten (nur RX)
Importar lista CSV de canales (OpenGD77 CPS Channels.csv o CHIRP)|Import channel CSV list (OpenGD77 CPS Channels.csv or CHIRP)|Importer une liste CSV de canaux (OpenGD77 CPS Channels.csv ou CHIRP)|CSV-Kanalliste importieren (OpenGD77 CPS Channels.csv oder CHIRP)
Plantilla del archivo abierto: se preservan sus ajustes no importados|Open file template: settings not imported are preserved|Modèle du fichier ouvert : les réglages non importés sont conservés|Vorlage der geöffneten Datei: nicht importierte Einstellungen bleiben erhalten
Abre o lee una configuracion primero|Open or read a configuration first|Ouvrez ou lisez d’abord une configuration|Zuerst eine Konfiguration öffnen oder lesen
Actualizar plantillas|Refresh templates|Actualiser les modèles|Vorlagen aktualisieren
Agrupacion de escaneo Quansheng|Quansheng scan grouping|Regroupement de balayage Quansheng|Quansheng-Suchlaufgruppierung
Una lista para todo el lote|One list for the entire batch|Une liste pour tout le lot|Eine Liste für den gesamten Stapel
Por zona del canal|By channel zone|Par zone du canal|Nach Kanalzone
Por provincia / region|By province / region|Par province / région|Nach Provinz / Region
Por localidad|By locality|Par localité|Nach Ort
Lista unica (0 ninguna, 1-24, 25 todas)|Single list (0 none, 1–24, 25 all)|Liste unique (0 aucune, 1–24, 25 toutes)|Einzelliste (0 keine, 1–24, 25 alle)
0 canales preparados. Los tonos no se activan automaticamente; revisalos en el editor oficial.|0 channels staged. Tones are not enabled automatically; review them in the official editor.|0 canal préparé. Les tonalités ne sont pas activées automatiquement ; vérifiez-les dans l’éditeur officiel.|0 Kanäle vorbereitet. Töne werden nicht automatisch aktiviert; im offiziellen Editor prüfen.
RX / TX nominal|RX / nominal TX|RX / TX nominale|RX / nominelles TX
Anadir canales al archivo local abierto|Add channels to open local file|Ajouter les canaux au fichier local ouvert|Kanäle zur geöffneten lokalen Datei hinzufügen
Exportar canales FM CSV CHIRP (solo RX)|Export FM channels as CHIRP CSV (RX only)|Exporter les canaux FM en CSV CHIRP (RX uniquement)|FM-Kanäle als CHIRP-CSV exportieren (nur RX)
Guardar proyecto de canales JSON|Save channel project as JSON|Enregistrer le projet de canaux en JSON|Kanalprojekt als JSON speichern
Instalacion directa de estos datos no disponible con las garantias actuales|Direct installation of this data is unavailable under current safeguards|Installation directe de ces données indisponible avec les garanties actuelles|Direkte Installation dieser Daten unter den derzeitigen Schutzbedingungen nicht verfügbar
Listo. Sin solicitudes externas ni geolocalizacion automatica.|Ready. No external requests or automatic geolocation.|Prêt. Aucune requête externe ni géolocalisation automatique.|Bereit. Keine externen Anfragen oder automatische Standortermittlung.
Detener seguimiento CAT|Stop CAT tracking|Arrêter le suivi CAT|CAT-Nachführung stoppen
Seguimiento CAT detenido. El firmware caduca las ordenes tras 3 s sin renovacion.|CAT tracking stopped. The firmware expires commands after 3 s without renewal.|Suivi CAT arrêté. Le firmware expire les commandes après 3 s sans renouvellement.|CAT-Nachführung gestoppt. Firmware lässt Befehle nach 3 s ohne Erneuerung verfallen.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Firmware a medida|Custom firmware|Firmware personnalisé|Angepasste Firmware
Firmware a la carta|Firmware à la carte|Firmware à la carte|Firmware nach Wunsch
Alternativa local: el repositorio web incluye|Local alternative: the web repository includes|Solution locale : le dépôt web inclut|Lokale Alternative: Das Web-Repository enthält
para crear Bricohams V3 sobre F4HWN v6.1.0 con opciones|to build Bricohams V3 on F4HWN v6.1.0 with options|pour créer Bricohams V3 sur F4HWN v6.1.0 avec les options|zum Erstellen von Bricohams V3 auf F4HWN v6.1.0 mit Optionen
Bricohams:|Bricohams:|Bricohams :|Bricohams:
Edicion base|Base edition|Édition de base|Basisausgabe
Filtrar opciones|Filter options|Filtrer les options|Optionen filtern
Activa|Enabled|Activée|Aktiv
Opción|Option|Option|Option
En la edicion|In this edition|Dans l’édition|In der Ausgabe
Valor para el campo options del workflow|Value for the workflow options field|Valeur du champ options du workflow|Wert für das Workflow-Feld options
Repositorio de compilacion|Build repository|Dépôt de compilation|Build-Repository
Copiar peticion|Copy request|Copier la demande|Anforderung kopieren
Abrir el workflow ↗|Open workflow ↗|Ouvrir le workflow ↗|Workflow öffnen ↗
Imagenes Bricohams locales: ARDF, Satelites y Espectro|Local Bricohams images: ARDF, Satellites and Spectrum|Images Bricohams locales : ARDF, Satellites et Spectre|Lokale Bricohams-Abbilder: ARDF, Satelliten und Spektrum
Modulo de la imagen|Image module|Module de l’image|Abbildmodul
ARDF / caza del zorro|ARDF / fox hunting|ARDF / chasse au renard|ARDF / Fuchsjagd
Satelites / Doppler RX manual|Satellites / manual RX Doppler|Satellites / Doppler RX manuel|Satelliten / manuelles RX-Doppler
Espectro / presets RAM|Spectrum / RAM presets|Spectre / préréglages RAM|Spektrum / RAM-Voreinstellungen
Comando PowerShell desde el repositorio web|PowerShell command from the web repository|Commande PowerShell depuis le dépôt web|PowerShell-Befehl aus dem Web-Repository
Controles, fuentes, licencias y limites|Controls, sources, licenses and limitations|Commandes, sources, licences et limites|Bedienung, Quellen, Lizenzen und Einschränkungen
Copiar comando local|Copy local command|Copier la commande locale|Lokalen Befehl kopieren
Comprobar la compilacion descargada|Verify downloaded build|Vérifier la compilation téléchargée|Heruntergeladenen Build prüfen
Carga juntos SHA256SUMS, build-info.json y los .bin/.app del artefacto|Load SHA256SUMS, build-info.json and the artifact's .bin/.app files together|Chargez ensemble SHA256SUMS, build-info.json et les fichiers .bin/.app de l’artefact|SHA256SUMS, build-info.json und die .bin/.app-Dateien des Artefakts zusammen laden
Sin archivos.|No files.|Aucun fichier.|Keine Dateien.
Usar este firmware en Instalar en slot|Use this firmware in Install to slot|Utiliser ce firmware dans Installer dans un slot|Diese Firmware unter Im Slot installieren verwenden
Calibracion, logo y Flash externa|Calibration, logo and external Flash|Étalonnage, logo et Flash externe|Kalibrierung, Logo und externer Flash
Calibracion propia (512 bytes)|Own calibration (512 bytes)|Étalonnage de votre unité (512 octets)|Eigene Kalibrierung (512 Bytes)
Copia BIN de calibracion de esta radio|BIN calibration backup from this radio|Sauvegarde BIN de l’étalonnage de cette radio|BIN-Kalibrierungssicherung dieses Geräts
Backup calibracion BIN + manifiesto|Back up calibration BIN + manifest|Sauvegarder l’étalonnage BIN + manifeste|Kalibrierungs-BIN + Manifest sichern
Restore calibracion propia|Restore own calibration|Restaurer l’étalonnage de votre unité|Eigene Kalibrierung wiederherstellen
Sin archivo de calibracion seleccionado.|No calibration file selected.|Aucun fichier d’étalonnage sélectionné.|Keine Kalibrierungsdatei ausgewählt.
Logo de arranque|Boot logo|Logo de démarrage|Startlogo
Logo PNG o BIN|PNG or BIN logo|Logo PNG ou BIN|PNG- oder BIN-Logo
Leer y descargar logo BIN / PNG|Read and download BIN / PNG logo|Lire et télécharger le logo BIN / PNG|BIN-/PNG-Logo lesen und herunterladen
Instalar logo y verificar|Install logo and verify|Installer le logo et vérifier|Logo installieren und prüfen
Sin logo preparado.|No logo prepared.|Aucun logo préparé.|Kein Logo vorbereitet.
Backup y Restore Flash externa (2 MiB)|External Flash backup and restore (2 MiB)|Sauvegarde et restauration Flash externe (2 MiB)|Externe Flash-Sicherung und -Wiederherstellung (2 MiB)
Backup Flash externa BIN de esta radio (2097152 bytes)|External Flash BIN backup from this radio (2097152 bytes)|Sauvegarde BIN de la Flash externe de cette radio (2097152 octets)|Externe Flash-BIN-Sicherung dieses Geräts (2097152 Bytes)
Backup Flash BIN + manifiesto|Back up Flash BIN + manifest|Sauvegarder la Flash BIN + manifeste|Flash-BIN + Manifest sichern
Restore Flash externa y verificar|Restore external Flash and verify|Restaurer la Flash externe et vérifier|Externen Flash wiederherstellen und prüfen
Sin backup Flash seleccionado.|No Flash backup selected.|Aucune sauvegarde Flash sélectionnée.|Keine Flash-Sicherung ausgewählt.
Recursos externos F4HWN v7/v8|F4HWN v7/v8 external resources|Ressources externes F4HWN v7/v8|Externe F4HWN-v7/v8-Ressourcen
Paquete completo FWAT v7/v8 o recursos FWA1|Full FWAT v7/v8 package or FWA1 resources|Paquet complet FWAT v7/v8 ou ressources FWA1|Vollständiges FWAT-v7/v8-Paket oder FWA1-Ressourcen
Comprobar recursos sin escribir|Check resources without writing|Vérifier les ressources sans écrire|Ressourcen ohne Schreiben prüfen
Instalar recursos del firmware activo|Install active firmware resources|Installer les ressources du firmware actif|Ressourcen der aktiven Firmware installieren
Sin recursos comprobados.|No resources checked.|Aucune ressource vérifiée.|Keine Ressourcen geprüft.
Restablecer de fabrica: asistente nativo|Factory reset: native wizard|Rétablissement d’usine : assistant natif|Werkseinstellungen: integrierter Assistent
Descargar Flash stock oficial|Download official stock Flash|Télécharger la Flash d’usine officielle|Offiziellen Werks-Flash herunterladen
Descargar firmware stock oficial|Download official stock firmware|Télécharger le firmware d’usine officiel|Offizielle Werksfirmware herunterladen
Selecciona los dos BIN stock (Flash externa + firmware interno)|Select both stock BIN files (external Flash + internal firmware)|Sélectionnez les deux BIN d’usine (Flash externe + firmware interne)|Beide Werks-BIN-Dateien auswählen (externer Flash + interne Firmware)
Verificar archivos stock|Verify stock files|Vérifier les fichiers d’usine|Werksdateien prüfen
1. Restaurar Flash stock y verificar|1. Restore stock Flash and verify|1. Restaurer la Flash d’usine et vérifier|1. Werks-Flash wiederherstellen und prüfen
2. Conectar en DFU y grabar stock|2. Connect in DFU and write stock firmware|2. Connecter en DFU et écrire le firmware d’usine|2. Im DFU-Modus verbinden und Werksfirmware schreiben
Selecciona el modelo exacto. No se ha iniciado ninguna restauracion.|Select the exact model. No restoration has been started.|Sélectionnez le modèle exact. Aucune restauration n’a commencé.|Genaues Modell auswählen. Es wurde keine Wiederherstellung gestartet.
Firmware principal / DFU Bricohams|Main firmware / Bricohams DFU|Firmware principal / DFU Bricohams|Hauptfirmware / Bricohams DFU
Firmware principal BIN v6 o paquete v7/v8|Main firmware BIN v6 or v7/v8 package|Firmware principal BIN v6 ou paquet v7/v8|Hauptfirmware-BIN v6 oder v7/v8-Paket
Preparar firmware principal y bloquear sesion|Prepare main firmware and lock session|Préparer le firmware principal et verrouiller la session|Hauptfirmware vorbereiten und Sitzung sperren
Sin firmware preparado. No se ejecuta DFU automaticamente.|No firmware prepared. DFU does not run automatically.|Aucun firmware préparé. DFU ne s’exécute pas automatiquement.|Keine Firmware vorbereitet. DFU wird nicht automatisch ausgeführt.
Catalogo precompilado: instalar sin compilar|Precompiled catalog: install without building|Catalogue précompilé : installer sans compiler|Vorkompilierter Katalog: ohne Kompilieren installieren
Imagen|Image|Image|Abbild
Cargando catalogo...|Loading catalog…|Chargement du catalogue…|Katalog wird geladen…
Verificando indice...|Verifying index…|Vérification de l’index…|Index wird geprüft…
Confirmo modelo y acepto la condicion Beta cuando corresponda.|I confirm the model and accept Beta status where applicable.|Je confirme le modèle et accepte le statut Bêta le cas échéant.|Ich bestätige das Modell und akzeptiere gegebenenfalls den Beta-Status.
Descargar, verificar y preparar para slot|Download, verify and prepare for slot|Télécharger, vérifier et préparer pour le slot|Herunterladen, prüfen und für Slot vorbereiten
Descargar BIN y manifiesto|Download BIN and manifest|Télécharger le BIN et le manifeste|BIN und Manifest herunterladen
autorias originales|original authorship|auteurs d’origine|ursprüngliche Urheberschaft
y|and|et|und
aviso Bricohams|Bricohams notice|avis Bricohams|Bricohams-Hinweis
. Codigo y reproduccion:|. Source code and reproduction:|. Code source et reproduction :|. Quellcode und Reproduktion:
repositorio Bricohams|Bricohams repository|dépôt Bricohams|Bricohams-Repository
Catalogo de apps Labs precompiladas|Precompiled Labs app catalog|Catalogue d’applications Labs précompilées|Katalog vorkompilierter Labs-Apps
Confirmo modelo, Labs y compatibilidad ABI/API de mi firmware.|I confirm my model, Labs and firmware ABI/API compatibility.|Je confirme le modèle, Labs et la compatibilité ABI/API de mon firmware.|Ich bestätige Modell, Labs und ABI-/API-Kompatibilität meiner Firmware.
Verificar y preparar app|Verify and prepare app|Vérifier et préparer l’application|App prüfen und vorbereiten
Descargar app y manifiesto|Download app and manifest|Télécharger l’application et le manifeste|App und Manifest herunterladen
Sin balizas ni apps de socorro en este catalogo de pruebas.|No beacons or distress apps in this test catalog.|Aucune balise ni application de détresse dans ce catalogue de test.|Keine Baken oder Notruf-Apps in diesem Testkatalog.
Licencia Apache|Apache license|Licence Apache|Apache-Lizenz
autoria original|original authorship|auteur d’origine|ursprüngliche Urheberschaft
. Para instalar, consulta huecos y usa Instalar app y verificar.|. To install, query positions and use Install app and verify.|. Pour installer, consultez les emplacements et utilisez Installer l’application et vérifier.|. Zum Installieren Plätze abfragen und App installieren und prüfen verwenden.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Preparador web de canales FM/DMR de Espana y AM aerea con capacidades confirmadas. Reutiliza archivos de las otras familias. Sin USB ni RDT nativo.|Web planner for Spanish FM/DMR and aviation AM channels with confirmed capabilities. Reuses files from other families. No USB or native RDT.|Préparateur web de canaux FM/DMR d’Espagne et AM aéronautique avec capacités confirmées. Réutilise les fichiers des autres familles. Sans USB ni RDT natif.|Web-Planer für spanische FM-/DMR- und Flugfunk-AM-Kanäle mit bestätigten Fähigkeiten. Nutzt Dateien anderer Familien. Kein USB oder natives RDT.
Entrar al editor AnyTone|Open AnyTone editor|Ouvrir l’éditeur AnyTone|AnyTone-Editor öffnen
Parecidas por fuera. Diferentes por dentro.|Similar outside. Different inside.|Semblables à l’extérieur. Différentes à l’intérieur.|Außen ähnlich. Innen unterschiedlich.
OpenGD77 y F4HWN no son firmware intercambiables. Confirma el modelo, la revision de hardware y el firmware antes de conectar o escribir.|OpenGD77 and F4HWN are not interchangeable firmware. Confirm the model, hardware revision and firmware before connecting or writing.|OpenGD77 et F4HWN ne sont pas des firmwares interchangeables. Confirmez le modèle, la révision matérielle et le firmware avant connexion ou écriture.|OpenGD77 und F4HWN sind keine austauschbaren Firmwares. Vor Verbindung oder Schreiben Modell, Hardwareversion und Firmware prüfen.
USB / Serial local|Local USB / Serial|USB / série local|USB / Seriell lokal
Importar user.csv en navegador. Consulta directa bloqueada por CORS del proveedor; descarga e importacion por API solo en servidor local|Import user.csv in browser. Direct queries blocked by provider CORS; API download and import only on local server|Importer user.csv dans le navigateur. Requête directe bloquée par le CORS du fournisseur ; téléchargement et importation API uniquement sur serveur local|user.csv im Browser importieren. Direkte Abfrage durch Anbieter-CORS gesperrt; API-Download und -Import nur auf lokalem Server
Consulta e importacion directa en web por prefijo TG. No activa salas ni configura el hotspot|Direct web query and import by TG prefix. Does not activate rooms or configure the hotspot|Requête et importation directes sur le web par préfixe TG. N’active pas de salons et ne configure pas le hotspot|Direkte Web-Abfrage und Import nach TG-Präfix. Aktiviert keine Räume und konfiguriert keinen Hotspot
Importar JSON autorizado en web. Consulta API autenticada necesita servidor; no se exponen tokens en Pages|Import authorized JSON on the web. Authenticated API queries require a server; tokens are not exposed on Pages|Importer du JSON autorisé sur le web. Les requêtes API authentifiées nécessitent un serveur ; aucun jeton exposé sur Pages|Genehmigtes JSON im Web importieren. Authentifizierte API-Abfragen benötigen einen Server; keine Token-Offenlegung auf Pages
Disponible en navegador con lista publicada, calculo local y edicion de lista SAT o memorias RX|Available in browser with published list, local calculation and editing of SAT list or RX memories|Disponible dans le navigateur avec liste publiée, calcul local et modification de la liste SAT ou des mémoires RX|Im Browser mit veröffentlichter Liste, lokaler Berechnung und Bearbeitung der SAT-Liste oder RX-Speicher verfügbar
Flasheo, calibrar/restaurar, voces, base masiva DMR, ajustes generales, editor de zonas completo y canales extendidos|Flashing, calibration/restore, voices, bulk DMR database, general settings, full zone editor and extended channels|Flashage, étalonnage/restauration, voix, base DMR massive, réglages généraux, éditeur complet de zones et canaux étendus|Flashen, Kalibrieren/Wiederherstellen, Stimmen, DMR-Massendatenbank, allgemeine Einstellungen, vollständiger Zoneneditor und erweiterte Kanäle
Atlas tecnico UV-K5 V3: hardware, protocolos y esquemas|UV-K5 V3 technical atlas: hardware, protocols and diagrams|Atlas technique UV-K5 V3 : matériel, protocoles et schémas|Technischer Atlas UV-K5 V3: Hardware, Protokolle und Schaltpläne
Editor web sin instalacion. Proyecto portable y CSV de intercambio: NO son un archivo RDT ni un CSV certificado para importar directamente al CPS AnyTone.|Web editor with no installation. Portable project and interchange CSV: these are NOT an RDT file or a certified CSV for direct import into AnyTone CPS.|Éditeur web sans installation. Projet portable et CSV d’échange : ce ne sont NI un fichier RDT NI un CSV certifié pour importation directe dans le CPS AnyTone.|Web-Editor ohne Installation. Portables Projekt und Austausch-CSV: KEINE RDT-Datei und kein zertifiziertes CSV für direkten Import ins AnyTone-CPS.
No hay programacion USB, flasheo ni respaldo AnyTone implementados. No conectes este editor como si fuera un CPS completo. Antes de escribir con el CPS del fabricante, lee y guarda el original y verifica modelo, firmware y formato. Todos los canales preparados son solo RX.|AnyTone USB programming, flashing and backup are not implemented. Do not treat this editor as a complete CPS. Before writing with the manufacturer's CPS, read and save the original and verify model, firmware and format. All prepared channels are RX only.|La programmation USB, le flashage et la sauvegarde AnyTone ne sont pas implémentés. Ne considérez pas cet éditeur comme un CPS complet. Avant d’écrire avec le CPS du fabricant, lisez et sauvegardez l’original, puis vérifiez modèle, firmware et format. Tous les canaux préparés sont en réception seule.|AnyTone-USB-Programmierung, Flashen und Sicherung sind nicht implementiert. Diesen Editor nicht als vollständiges CPS verwenden. Vor dem Schreiben mit dem Hersteller-CPS das Original lesen und sichern sowie Modell, Firmware und Format prüfen. Alle vorbereiteten Kanäle sind nur RX.
No hay una base nacional de repetidores ni aeropuertos incluida o certificada. Importa datos actuales autorizados; el resumen distingue los registros presentes de los pendientes. PMR446 solo escucha: estas radios no se convierten en equipos PMR446 homologados.|No national repeater or airport database is included or certified. Import current authorized data; the summary distinguishes existing from pending records. PMR446 is listen-only: these radios do not become approved PMR446 equipment.|Aucune base nationale de répéteurs ou d’aéroports incluse ou certifiée. Importez des données actuelles autorisées ; le résumé distingue les enregistrements présents et en attente. PMR446 en écoute seule : ces radios ne deviennent pas des équipements PMR446 homologués.|Keine nationale Relais- oder Flughafendatenbank enthalten oder zertifiziert. Aktuelle, genehmigte Daten importieren; die Übersicht trennt vorhandene und ausstehende Einträge. PMR446 nur zum Hören: Diese Geräte werden dadurch nicht zu zugelassenen PMR446-Geräten.
He comprobado en el manual del modelo exacto la recepcion AM 118-136.99 MHz (no basta cobertura FM). Solo para el perfil Otro.|I have checked the exact model's manual for AM reception at 118–136.99 MHz (FM coverage is not enough). Only for the Other profile.|J’ai vérifié dans le manuel du modèle exact la réception AM 118–136.99 MHz (la couverture FM ne suffit pas). Uniquement pour le profil Autre.|Ich habe im Handbuch des genauen Modells AM-Empfang bei 118–136.99 MHz geprüft (FM-Abdeckung reicht nicht). Nur für das Profil Andere.
He comprobado en el manual del modelo exacto la recepcion FM comercial 87.5-108 MHz. Solo RX y solo para el perfil Otro.|I have checked the exact model's manual for broadcast FM reception at 87.5–108 MHz. RX only and only for the Other profile.|J’ai vérifié dans le manuel du modèle exact la réception FM commerciale 87.5–108 MHz. RX uniquement et seulement pour le profil Autre.|Ich habe im Handbuch des genauen Modells UKW-Rundfunkempfang bei 87.5–108 MHz geprüft. Nur RX und nur für das Profil Andere.
Los perfiles no certifican compatibilidad de todas las variantes. Las capacidades AM no se deducen del nombre de familia.|Profiles do not certify compatibility of all variants. AM capabilities cannot be inferred from a family name.|Les profils ne certifient pas la compatibilité de toutes les variantes. Les capacités AM ne se déduisent pas du nom de famille.|Profile bestätigen nicht die Kompatibilität aller Varianten. AM-Fähigkeiten lassen sich nicht vom Familiennamen ableiten.
Archivo OpenGD77 estandar 128 KiB, Quansheng F4HWN v6 o proyecto AnyTone JSON|Standard 128 KiB OpenGD77 file, Quansheng F4HWN v6 or AnyTone JSON project|Fichier OpenGD77 standard 128 KiB, Quansheng F4HWN v6 ou projet AnyTone JSON|Standard-OpenGD77-Datei mit 128 KiB, Quansheng F4HWN v6 oder AnyTone-JSON-Projekt
Los binarios originales no se modifican. Se trasladan frecuencias y parametros conocidos, no calibracion ni ajustes propietarios. En DMR se conserva CC/TS; TG y listas RX requieren revision. Los tonos analogicos no se convierten: se anotan para revisar.|Original binaries are not modified. Known frequencies and parameters are transferred, not calibration or proprietary settings. DMR retains CC/TS; TG and RX lists require review. Analog tones are not converted: they are noted for review.|Les binaires originaux ne sont pas modifiés. Les fréquences et paramètres connus sont transférés, pas l’étalonnage ni les réglages propriétaires. En DMR, CC/TS sont conservés ; TG et listes RX sont à vérifier. Les tonalités analogiques ne sont pas converties : elles sont notées pour vérification.|Original-Binärdateien bleiben unverändert. Bekannte Frequenzen und Parameter werden übernommen, nicht Kalibrierung oder proprietäre Einstellungen. DMR behält CC/TS; TG und RX-Listen prüfen. Analoge Töne werden nicht konvertiert, sondern zur Prüfung vermerkt.
Repetidores: JSON autorizado RepeaterBook (results), RadioID (rptrs) o URE (items)|Repeaters: authorized RepeaterBook (results), RadioID (rptrs) or URE (items) JSON|Répéteurs : JSON autorisé RepeaterBook (results), RadioID (rptrs) ou URE (items)|Relais: genehmigtes JSON von RepeaterBook (results), RadioID (rptrs) oder URE (items)
Se reutiliza el normalizador FM/DMR de las otras familias. No se inventan TS ni TG del repetidor: TS1/TG0 son marcadores pendientes de configuracion. La consulta autenticada sigue disponible en|The FM/DMR normalizer from other families is reused. Repeater TS and TG are not invented: TS1/TG0 are placeholders awaiting configuration. Authenticated queries remain available in|Le normaliseur FM/DMR des autres familles est réutilisé. TS et TG du répéteur ne sont pas inventés : TS1/TG0 sont des repères à configurer. La requête authentifiée reste disponible dans|Der FM-/DMR-Normalisierer anderer Familien wird wiederverwendet. Relais-TS und -TG werden nicht erfunden: TS1/TG0 sind noch zu konfigurierende Platzhalter. Authentifizierte Abfragen sind weiterhin verfügbar in
; aqui puedes importar su exportacion autorizada.|; you can import its authorized export here.| ; vous pouvez importer ici son exportation autorisée.|; dessen genehmigter Export kann hier importiert werden.
Aeropuertos: JSON con results y campos name, frequencyMHz, source|Airports: JSON with results and fields name, frequencyMHz, source|Aéroports : JSON avec results et les champs name, frequencyMHz, source|Flughäfen: JSON mit results und den Feldern name, frequencyMHz, source
Usa frecuencias RF verificadas en AIP ENAIRE vigente, no designadores de canal 8.33 kHz. Incluye aeropuerto/servicio en name y referencia AIP en source.|Use RF frequencies verified in the current ENAIRE AIP, not 8.33 kHz channel designators. Include airport/service in name and the AIP reference in source.|Utilisez les fréquences RF vérifiées dans l’AIP ENAIRE en vigueur, pas les désignateurs de canal 8.33 kHz. Indiquez l’aéroport/service dans name et la référence AIP dans source.|In der aktuellen ENAIRE-AIP geprüfte RF-Frequenzen verwenden, keine 8.33-kHz-Kanalkennungen. Flughafen/Dienst in name und AIP-Referenz in source angeben.
Consultar AIP ENAIRE|View ENAIRE AIP|Consulter l’AIP ENAIRE|ENAIRE-AIP ansehen
. Si cargas una ubicacion, los registros deben incluir coordenadas para filtrarse. Sin ubicacion se importa la lista completa.|. If you load a location, records must include coordinates to be filtered. Without a location the entire list is imported.|. Si vous chargez une position, les enregistrements doivent avoir des coordonnées pour être filtrés. Sans position, la liste complète est importée.|. Wird ein Standort geladen, müssen die Einträge Koordinaten zum Filtern enthalten. Ohne Standort wird die gesamte Liste importiert.
La geolocalizacion solo se solicita al pulsar este boton y se usa en memoria para filtrar archivos locales; no se envia a ningun servidor. Carga listas autorizadas/vigentes con coordenadas.|Geolocation is requested only when you click this button and is used in memory to filter local files; it is not sent to any server. Load authorized, current lists with coordinates.|La géolocalisation n’est demandée qu’au clic sur ce bouton et sert en mémoire à filtrer les fichiers locaux ; elle n’est envoyée à aucun serveur. Chargez des listes autorisées et actuelles avec coordonnées.|Standort wird nur beim Anklicken angefordert und im Arbeitsspeicher zum Filtern lokaler Dateien verwendet; keine Übertragung an Server. Genehmigte, aktuelle Listen mit Koordinaten laden.
Emisoras FM comerciales: JSON results con name, frequencyMHz, latitude, longitude y source|Broadcast FM stations: JSON results with name, frequencyMHz, latitude, longitude and source|Stations FM commerciales : JSON results avec name, frequencyMHz, latitude, longitude et source|UKW-Rundfunksender: JSON results mit name, frequencyMHz, latitude, longitude und source
Se filtran localmente por distancia y se preparan solo para recepcion, tras confirmar que el modelo exacto cubre FM comercial. Debe ser una lista con licencia/uso autorizado; esta aplicacion no descarga ni inventa frecuencias locales.|They are filtered locally by distance and prepared for reception only after confirming broadcast FM support on the exact model. The list must be licensed/authorized; this application does not download or invent local frequencies.|Filtrage local par distance et préparation en réception seule après confirmation de la couverture FM commerciale du modèle exact. La liste doit être sous licence/autorisée ; l’application ne télécharge ni n’invente de fréquences locales.|Lokaler Entfernungsfilter und Vorbereitung nur zum Empfang nach Bestätigung der UKW-Rundfunkfähigkeit des genauen Modells. Die Liste muss lizenziert/genehmigt sein; die Anwendung lädt keine lokalen Frequenzen herunter und erfindet keine.
FM comercial 87.5-108 MHz (solo RX, requiere capacidad confirmada)|Broadcast FM 87.5–108 MHz (RX only, confirmed capability required)|FM commerciale 87.5–108 MHz (RX uniquement, capacité confirmée requise)|UKW-Rundfunk 87.5–108 MHz (nur RX, bestätigte Fähigkeit erforderlich)
Exporta antes de cerrar o cambiar de pagina: no se guarda automaticamente. TG0 no es un contacto utilizable; revisa tonos, TS, TG, ID DMR, zonas y limites del modelo antes de convertir con su CPS. No se habilita TX desde esta Beta.|Export before closing or changing pages: it is not saved automatically. TG0 is not a usable contact; review tones, TS, TG, DMR ID, zones and model limitations before converting with its CPS. This Beta does not enable TX.|Exportez avant de fermer ou changer de page : aucun enregistrement automatique. TG0 n’est pas un contact utilisable ; vérifiez tonalités, TS, TG, ID DMR, zones et limites du modèle avant conversion avec son CPS. Cette Bêta n’active pas TX.|Vor dem Schließen oder Seitenwechsel exportieren: keine automatische Speicherung. TG0 ist kein nutzbarer Kontakt; Töne, TS, TG, DMR-ID, Zonen und Modellgrenzen vor CPS-Konvertierung prüfen. Diese Beta aktiviert kein TX.
Consulta proveedores solo al pulsar un boton. Los datos se preparan localmente; no se envian copias ni codeplugs. Todos los canales importados empiezan|Providers are queried only when you click a button. Data is prepared locally; backups and codeplugs are not sent. All imported channels start as|Les fournisseurs ne sont interrogés qu’au clic sur un bouton. Préparation locale ; aucune sauvegarde ni codeplug envoyé. Tous les canaux importés commencent en|Anbieter werden nur auf Knopfdruck abgefragt. Daten werden lokal vorbereitet; keine Übertragung von Sicherungen oder Codeplugs. Alle importierten Kanäle beginnen mit
Solo consulta y exportacion: no se convierten a FM VHF/UHF ni se escriben en el banco de canales. AM requiere receptor compatible; FM comercial requiere su receptor de radiodifusion. Las plantillas no prueban que tu firmware pueda programarlas. Verifica AIP/NOTAM y emisoras vigentes. Fuentes consultadas el 26-10-2026.|View and export only: not converted to VHF/UHF FM or written to the channel bank. AM requires a compatible receiver; broadcast FM requires a broadcast receiver. Templates do not prove your firmware can program them. Check current AIP/NOTAM and stations. Sources checked October 26, 2026.|Consultation et exportation uniquement : aucune conversion en FM VHF/UHF ni écriture dans la banque de canaux. AM nécessite un récepteur compatible ; la FM commerciale nécessite son récepteur de radiodiffusion. Les modèles ne prouvent pas que votre firmware peut les programmer. Vérifiez AIP/NOTAM et stations en vigueur. Sources consultées le 26-10-2026.|Nur Ansicht und Export: keine Konvertierung in VHF-/UHF-FM oder Schreiben in die Kanalbank. AM erfordert einen kompatiblen Empfänger; UKW-Rundfunk einen Rundfunkempfänger. Vorlagen beweisen keine Programmierfähigkeit der Firmware. Aktuelle AIP/NOTAM und Sender prüfen. Quellen geprüft am 26.10.2026.
AM: Murcia LEMI, San Javier LELC, Alicante-Elche LEAL y guardia 121.500 MHz. Se muestra la portadora RF y, cuando procede, el designador 8.33 kHz por separado. FM Murcia: seleccion de Onda Regional y OR Musica; no es un catalogo exhaustivo de cadenas comerciales ni se filtra por ubicacion.|AM: Murcia LEMI, San Javier LELC, Alicante-Elche LEAL and emergency 121.500 MHz. RF carrier and, where applicable, the 8.33 kHz designator are displayed separately. Murcia FM: a selection of Onda Regional and OR Musica; not an exhaustive commercial station catalog or filtered by location.|AM : Murcia LEMI, San Javier LELC, Alicante-Elche LEAL et détresse 121.500 MHz. La porteuse RF et, le cas échéant, le désignateur 8.33 kHz sont affichés séparément. FM Murcie : sélection Onda Regional et OR Musica ; ni catalogue exhaustif des réseaux commerciaux ni filtrage par position.|AM: Murcia LEMI, San Javier LELC, Alicante-Elche LEAL und Notfrequenz 121.500 MHz. RF-Träger und gegebenenfalls 8.33-kHz-Kennung werden getrennt angezeigt. FM Murcia: Auswahl von Onda Regional und OR Musica; kein vollständiger kommerzieller Senderkatalog und kein Standortfilter.
Requiere aprobacion de RepeaterBook para esta aplicacion. Se conserva solo en memoria del servidor local hasta reiniciarlo; el token no se guarda en el navegador ni se devuelve por la API.|RepeaterBook approval for this application is required. Kept only in local server memory until restart; the token is not stored in the browser or returned by the API.|Approbation RepeaterBook requise pour cette application. Conservation uniquement en mémoire du serveur local jusqu’au redémarrage ; le jeton n’est ni enregistré dans le navigateur ni renvoyé par l’API.|RepeaterBook-Genehmigung für diese Anwendung erforderlich. Nur bis zum Neustart im lokalen Serverspeicher; das Token wird weder im Browser gespeichert noch über die API zurückgegeben.
. Data courtesy of RepeaterBook.com. Solo importacion para programar tu radio con autorizacion; sin scraping, mirrors ni directorio publico.|. Data courtesy of RepeaterBook.com. Authorized import for programming your radio only; no scraping, mirrors or public directory.|. Data courtesy of RepeaterBook.com. Importation autorisée pour programmer votre radio uniquement ; aucun scraping, miroir ou annuaire public.|. Data courtesy of RepeaterBook.com. Nur genehmigter Import zur eigenen Geräteprogrammierung; kein Scraping, Spiegeln oder öffentliches Verzeichnis.
El JSON se muestra para seleccionar y filtrar. Un CSV compatible pasa directamente a Canales preparados; no necesita token RepeaterBook. Los formatos CPS propietarios no se interpretan por su extension.|JSON is displayed for selection and filtering. A compatible CSV goes directly to Staged channels; no RepeaterBook token needed. Proprietary CPS formats are not interpreted by their extension.|Le JSON s’affiche pour sélection et filtrage. Un CSV compatible passe directement aux Canaux préparés ; aucun jeton RepeaterBook requis. Les formats CPS propriétaires ne sont pas interprétés d’après leur extension.|JSON wird zur Auswahl und Filterung angezeigt. Kompatibles CSV gelangt direkt zu Vorbereitete Kanäle; kein RepeaterBook-Token erforderlich. Proprietäre CPS-Formate werden nicht anhand der Dateiendung interpretiert.
Preset del ZIP Bricohams Studio aportado: ED5YBF, ED5YAK y ED5YAL. Vigencia no confirmada; solo RX, sin programar CTCSS. No es el catalogo nacional RepeaterBook. El CSV bloquea TX con Duplex off y conserva TX nominal en el comentario.|Preset from the supplied Bricohams Studio ZIP: ED5YBF, ED5YAK and ED5YAL. Current validity unconfirmed; RX only, no CTCSS programming. Not the national RepeaterBook catalog. CSV locks TX with Duplex off and keeps nominal TX in the comment.|Préréglage du ZIP Bricohams Studio fourni : ED5YBF, ED5YAK et ED5YAL. Validité non confirmée ; RX uniquement, sans programmation CTCSS. Ce n’est pas le catalogue national RepeaterBook. Le CSV bloque TX avec Duplex off et conserve TX nominale en commentaire.|Voreinstellung aus dem bereitgestellten Bricohams-Studio-ZIP: ED5YBF, ED5YAK und ED5YAL. Aktualität unbestätigt; nur RX, keine CTCSS-Programmierung. Nicht der nationale RepeaterBook-Katalog. CSV sperrt TX mit Duplex off und behält nominelles TX im Kommentar.
La consulta API RepeaterBook requiere servidor y aprobacion. Sin instalar nada puedes importar aqui un JSON obtenido con autorizacion. No se pide ni guarda el token en Pages.|RepeaterBook API queries require a server and approval. You can import authorized JSON here without installing anything. Pages does not request or store the token.|Les requêtes API RepeaterBook nécessitent un serveur et une approbation. Vous pouvez importer ici du JSON autorisé sans installation. Pages ne demande ni ne conserve le jeton.|RepeaterBook-API-Abfragen benötigen Server und Genehmigung. Genehmigtes JSON kann hier ohne Installation importiert werden. Pages fordert das Token weder an noch speichert es.
Consulta e importa al archivo local abierto al pulsar. No escribe la radio, no crea zonas ni asigna TG a canales. Maximo 1024 contactos totales, privados y grupos combinados. No sincroniza en segundo plano.|Click to query and import into the open local file. Does not write to the radio, create zones or assign TGs to channels. Maximum 1024 contacts total, private and groups combined. No background synchronization.|Cliquez pour consulter et importer dans le fichier local ouvert. Aucune écriture radio, création de zones ou affectation de TG aux canaux. Maximum 1024 contacts au total, privés et groupes réunis. Aucune synchronisation en arrière-plan.|Auf Klick abfragen und in die offene lokale Datei importieren. Kein Schreiben ins Gerät, Erstellen von Zonen oder Zuordnen von TG zu Kanälen. Maximal 1024 Kontakte insgesamt, privat und Gruppen zusammen. Keine Hintergrundsynchronisation.
RadioID: busqueda paginada por pais y estado. La zona/ciudad adicional y el texto se filtran en la pagina actual. Selecciona paginas conscientemente; no se descarga toda la base automaticamente. Se anaden contactos privados, no grupos de conversacion.|RadioID: paginated search by country and state. Additional region/city and text filters apply to the current page. Select pages deliberately; the entire database is not downloaded automatically. Adds private contacts, not talkgroups.|RadioID : recherche paginée par pays et état. Les filtres supplémentaires de région/ville et texte s’appliquent à la page actuelle. Choisissez les pages délibérément ; la base entière n’est pas téléchargée automatiquement. Ajoute des contacts privés, pas des groupes de conversation.|RadioID: seitenweise Suche nach Land und Bundesland. Zusätzliche Region/Stadt und Textfilter gelten für die aktuelle Seite. Seiten bewusst auswählen; kein automatischer Gesamtdownload. Fügt private Kontakte hinzu, keine Talkgroups.
Los pases se calculan con SGP4 en este navegador, no se descargan como horarios universales. La posicion no se envia a los proveedores. SatNOGS DB publica datos comunitarios: una frecuencia activa no garantiza que el satelite opere ahora como repetidor de voz.|Passes are calculated with SGP4 in this browser, not downloaded as universal schedules. Your location is not sent to providers. SatNOGS DB publishes community data: an active frequency does not guarantee the satellite is currently operating as a voice repeater.|Les passages sont calculés par SGP4 dans ce navigateur, pas téléchargés comme horaires universels. Votre position n’est pas envoyée aux fournisseurs. SatNOGS DB publie des données communautaires : une fréquence active ne garantit pas que le satellite fonctionne actuellement comme répéteur vocal.|Überflüge werden mit SGP4 im Browser berechnet, nicht als universeller Zeitplan geladen. Standort wird nicht an Anbieter gesendet. SatNOGS DB veröffentlicht Community-Daten: Eine aktive Frequenz garantiert keinen aktuellen Betrieb als Sprachrelais.
Lista SAT OpenGD77 (max. 25, bloque de datos personalizados tipo 3). Solo RX: sin subida, tonos ni APRS. Se conservan los satelites existentes y el resto de bloques (imagen de arranque, melodia, tema).|OpenGD77 SAT list (max. 25, custom data block type 3). RX only: no uplink, tones or APRS. Existing satellites and other blocks (boot image, melody, theme) are preserved.|Liste SAT OpenGD77 (max. 25, bloc de données personnalisées type 3). RX uniquement : sans liaison montante, tonalités ni APRS. Les satellites existants et les autres blocs (image de démarrage, mélodie, thème) sont conservés.|OpenGD77-SAT-Liste (max. 25, benutzerdefinierter Datenblock Typ 3). Nur RX: kein Uplink, Töne oder APRS. Vorhandene Satelliten und übrige Blöcke (Startbild, Melodie, Thema) bleiben erhalten.
TLE obligatorio con epoca de menos de 7 dias. Precision de muestreo 5 s; cruces refinados a 0,5 s. Sin relieve ni correccion atmosferica. No controla antenas; el Doppler se compensa con canales por tramos.|TLE required with an epoch less than 7 days old. Sampling precision 5 s; crossings refined to 0.5 s. No terrain or atmospheric correction. Does not control antennas; Doppler is compensated using stepped channels.|TLE requis avec époque de moins de 7 jours. Échantillonnage de 5 s ; franchissements affinés à 0,5 s. Sans relief ni correction atmosphérique. Aucun contrôle d’antenne ; compensation Doppler par canaux successifs.|TLE mit Epoche jünger als 7 Tage erforderlich. Abtastung 5 s; Durchgänge auf 0,5 s verfeinert. Keine Gelände- oder Atmosphärenkorrektur. Keine Antennensteuerung; Dopplerkompensation mit gestuften Kanälen.
Quansheng: los canales Doppler se cargan como memorias FM escalonadas en la configuracion local F4HWN v6. No es control continuo del modulo Doppler ni carga de TLE en el firmware. Lee primero la configuracion y elige una plantilla FM abajo; el envio fisico mantiene los requisitos de respaldo.|Quansheng: Doppler channels are loaded as stepped FM memories in the local F4HWN v6 configuration. This is not continuous Doppler module control or TLE loading into firmware. Read configuration first and choose an FM template below; physical transfer retains backup requirements.|Quansheng : les canaux Doppler sont chargés en mémoires FM échelonnées dans la configuration locale F4HWN v6. Ni contrôle continu du module Doppler ni chargement de TLE dans le firmware. Lisez d’abord la configuration et choisissez un modèle FM ci-dessous ; le transfert physique conserve les exigences de sauvegarde.|Quansheng: Dopplerkanäle werden als gestufte FM-Speicher in die lokale F4HWN-v6-Konfiguration geladen. Keine kontinuierliche Dopplermodulsteuerung oder TLE-Übertragung in die Firmware. Zuerst Konfiguration lesen und FM-Vorlage unten wählen; physische Übertragung erfordert weiterhin Sicherungen.
Una memoria por salto de frecuencia igual del Doppler; las ventanas son mas cortas cerca del maximo. Cambia de memoria a la hora indicada; estas memorias no siguen el Doppler solas.|One memory per equal Doppler frequency step; windows are shorter near the peak. Switch memories at the indicated time; these memories do not track Doppler by themselves.|Une mémoire par saut de fréquence Doppler égal ; les fenêtres sont plus courtes près du maximum. Changez de mémoire à l’heure indiquée ; ces mémoires ne suivent pas le Doppler seules.|Ein Speicher je gleich großem Doppler-Frequenzschritt; kürzere Fenster nahe dem Maximum. Zum angegebenen Zeitpunkt Speicher wechseln; diese Speicher folgen Doppler nicht selbstständig.
Solo imagen Satelites con CAT v1: entra en SAT RX y pulsa 8 en la radio. Selecciona un pase actualmente visible y una frecuencia FM. Este navegador calcula Doppler SGP4 y envia RX aproximadamente cada segundo; no carga TLE en la radio ni controla TX. Revisa el reloj del equipo. No inicia automaticamente pases futuros.|Satellites image with CAT v1 only: enter SAT RX and press 8 on the radio. Select a currently visible pass and an FM frequency. This browser calculates SGP4 Doppler and sends RX approximately every second; it does not load TLE into the radio or control TX. Check your computer clock. Future passes do not start automatically.|Image Satellites avec CAT v1 uniquement : entrez en SAT RX et appuyez sur 8 sur la radio. Sélectionnez un passage actuellement visible et une fréquence FM. Ce navigateur calcule le Doppler SGP4 et envoie RX environ chaque seconde ; il ne charge pas de TLE dans la radio et ne contrôle pas TX. Vérifiez l’horloge de l’ordinateur. Aucun démarrage automatique des passages futurs.|Nur Satellitenabbild mit CAT v1: SAT RX öffnen und am Gerät 8 drücken. Aktuell sichtbaren Überflug und FM-Frequenz wählen. Browser berechnet SGP4-Doppler und sendet RX etwa jede Sekunde; keine TLE-Übertragung ins Gerät oder TX-Steuerung. Rechneruhr prüfen. Keine automatische Ausführung zukünftiger Überflüge.
Se convierten canales FM dentro de VHF 136-174 / UHF 400-470 MHz. DMR, AM y formatos CSV propietarios se excluyen; contactos, TG Lists, zonas y tonos no se migran automaticamente. El canal se prepara solo para recepcion.|Converts FM channels within VHF 136–174 / UHF 400–470 MHz. DMR, AM and proprietary CSV formats are excluded; contacts, TG Lists, zones and tones are not migrated automatically. The channel is prepared for reception only.|Convertit les canaux FM VHF 136–174 / UHF 400–470 MHz. DMR, AM et CSV propriétaires exclus ; contacts, TG Lists, zones et tonalités ne sont pas migrés automatiquement. Le canal est préparé en réception seule.|Konvertiert FM-Kanäle innerhalb VHF 136–174 / UHF 400–470 MHz. DMR, AM und proprietäre CSV-Formate ausgeschlossen; Kontakte, TG Lists, Zonen und Töne werden nicht automatisch migriert. Kanal wird nur zum Empfang vorbereitet.
Por defecto las memorias participan en todas las listas. Agrupar asigna numeros 1-24 libres sin reemplazar listas existentes. Si faltan datos geograficos, se informa y no se cambia el archivo.|Memories participate in all lists by default. Grouping assigns free numbers 1–24 without replacing existing lists. Missing geographical data is reported and the file is not changed.|Par défaut, les mémoires participent à toutes les listes. Le regroupement attribue les numéros libres 1–24 sans remplacer les listes existantes. Les données géographiques manquantes sont signalées et le fichier n’est pas modifié.|Speicher sind standardmäßig in allen Listen. Gruppierung weist freie Nummern 1–24 zu, ohne vorhandene Listen zu ersetzen. Fehlende Geodaten werden gemeldet; die Datei bleibt unverändert.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Se inicia tras conectar y completar el respaldo, o inmediatamente en conexion de solo lectura. Comparte el puerto: cualquier operacion pausa el visor antes de enviar comandos. El visor por si solo no transmite ni pulsa teclas.|Starts after connecting and completing the backup, or immediately in a read-only connection. Shares the port: any operation pauses the viewer before sending commands. The viewer itself does not transmit or press keys.|Démarre après connexion et sauvegarde complète, ou immédiatement en lecture seule. Partage le port : toute opération met la visualisation en pause avant d’envoyer des commandes. La visualisation seule n’émet pas et n’appuie sur aucune touche.|Startet nach Verbindung und abgeschlossener Sicherung oder sofort bei Nur-Lese-Verbindung. Teilt den Port: Jeder Vorgang pausiert die Anzeige vor dem Senden von Befehlen. Die Anzeige allein sendet nicht und drückt keine Tasten.
Solo con respaldo completo y visor activo. Las teclas pueden cambiar ajustes persistentes; F1/F2 dependen de su asignacion en la radio y pueden activar funciones de emision. No se ofrece PTT. Cada envio requiere confirmacion y no acredita ejecucion por la radio.|Only with a full backup and active viewer. Keys can change persistent settings; F1/F2 depend on their radio assignments and may activate transmission functions. PTT is not provided. Each send requires confirmation and does not prove execution by the radio.|Uniquement avec sauvegarde complète et visualisation active. Les touches peuvent modifier des réglages persistants ; F1/F2 dépendent de leur affectation sur la radio et peuvent activer des fonctions d’émission. Aucun PTT fourni. Chaque envoi exige confirmation et ne prouve pas l’exécution par la radio.|Nur mit vollständiger Sicherung und aktiver Anzeige. Tasten können dauerhafte Einstellungen ändern; F1/F2 hängen von ihrer Gerätebelegung ab und können Sendefunktionen aktivieren. Kein PTT verfügbar. Jedes Senden erfordert Bestätigung und belegt keine Ausführung durch das Gerät.
Sin datos. Inicia el visor; requiere RF Log v2 habilitado en el firmware. No se inventan registros a partir del escaneo web.|No data. Start the viewer; RF Log v2 must be enabled in firmware. Records are not invented from web scans.|Aucune donnée. Démarrez la visualisation ; RF Log v2 doit être activé dans le firmware. Aucun enregistrement inventé à partir du balayage web.|Keine Daten. Anzeige starten; RF Log v2 muss in der Firmware aktiviert sein. Keine erfundenen Einträge aus dem Web-Suchlauf.
Operaciones locales con implementacion independiente. Estos accesos no abren UV Studio ni entregan el puerto a otra web. Cada escritura conserva sus requisitos de respaldo, confirmacion y verificacion.|Local operations with an independent implementation. These links do not open UV Studio or hand the port to another site. Every write retains its backup, confirmation and verification requirements.|Opérations locales avec implémentation indépendante. Ces accès n’ouvrent pas UV Studio et ne transmettent pas le port à un autre site. Toute écriture conserve ses exigences de sauvegarde, confirmation et vérification.|Lokale Vorgänge mit unabhängiger Implementierung. Diese Zugänge öffnen UV Studio nicht und übergeben den Port keiner anderen Website. Jeder Schreibvorgang behält seine Sicherungs-, Bestätigungs- und Prüfanforderungen.
DFU acepta BIN v6 y paquetes v7/v8 FWAT/FWA1. Los recursos v7/v8 se instalan despues, con respaldo nuevo y Build ID igual al firmware activo; no se cargan automaticamente ni en otros slots. No hay validacion fisica v7/v8 en esta unidad. Stock requiere dos archivos originales: no se sustituyen por copias inventadas.|DFU accepts v6 BIN and v7/v8 FWAT/FWA1 packages. v7/v8 resources are installed afterward with a new backup and a Build ID matching active firmware; they are not loaded automatically or into other slots. No physical v7/v8 validation on this unit. Stock requires two original files: fabricated copies are not substitutes.|DFU accepte les BIN v6 et paquets v7/v8 FWAT/FWA1. Les ressources v7/v8 s’installent ensuite avec une nouvelle sauvegarde et un Build ID égal au firmware actif ; pas de chargement automatique ni dans d’autres slots. Aucune validation physique v7/v8 sur cette unité. Le rétablissement d’usine exige deux fichiers originaux : pas de copies inventées.|DFU akzeptiert v6-BIN und v7/v8-FWAT/FWA1-Pakete. v7/v8-Ressourcen anschließend mit neuer Sicherung und zur aktiven Firmware passender Build ID installieren; nicht automatisch oder in andere Slots laden. Keine physische v7/v8-Validierung an diesem Gerät. Werkszustand erfordert zwei Originaldateien, keine erfundenen Kopien.
El codigo propio no elimina las licencias de firmware, apps, fuentes o recursos de terceros. Se conservan sus atribuciones y avisos; no se ofrece garantia juridica ni se atribuyen esas obras a Bricohams.|Our code does not remove licenses for third-party firmware, apps, fonts or resources. Their attribution and notices are retained; no legal guarantee is offered and those works are not attributed to Bricohams.|Notre code ne supprime pas les licences des firmwares, applications, polices ou ressources de tiers. Leurs attributions et avis sont conservés ; aucune garantie juridique offerte et ces œuvres ne sont pas attribuées à Bricohams.|Eigener Code hebt keine Lizenzen fremder Firmware, Apps, Schriftarten oder Ressourcen auf. Urheberangaben und Hinweise bleiben erhalten; keine rechtliche Garantie und keine Zuschreibung dieser Werke an Bricohams.
Selecciona y confirma el modelo arriba. Esta conexion permite leer canales y usar CAT sin esperar una copia Flash completa; no habilita ninguna escritura persistente. Para escribir, desconecta y usa Conectar y crear respaldo automatico.|Select and confirm the model above. This connection allows channel reading and CAT without waiting for a full Flash backup; it enables no persistent writing. To write, disconnect and use Connect and create automatic backup.|Sélectionnez et confirmez le modèle ci-dessus. Cette connexion permet la lecture des canaux et CAT sans attendre une sauvegarde Flash complète ; aucune écriture persistante activée. Pour écrire, déconnectez-vous et utilisez Connecter et créer une sauvegarde automatique.|Modell oben auswählen und bestätigen. Diese Verbindung erlaubt Kanallesen und CAT ohne vollständige Flash-Sicherung abzuwarten; kein dauerhaftes Schreiben. Zum Schreiben trennen und Verbinden und automatische Sicherung erstellen verwenden.
Solo para la imagen Bricohams Satelites con CAT v1: entra en SAT RX y pulsa 8 en la radio para habilitarlo. No compatible con F4HWN original, ARDF o Espectro. No transmite ni guarda VFO/canales/calibracion. No requiere respaldo para esta sintonia temporal; las escrituras persistentes conservan sus protecciones.|Only for the Bricohams Satellites image with CAT v1: enter SAT RX and press 8 on the radio to enable it. Not compatible with original F4HWN, ARDF or Spectrum. Does not transmit or save VFO/channels/calibration. No backup required for temporary tuning; persistent writes retain their protections.|Uniquement pour l’image Bricohams Satellites avec CAT v1 : entrez en SAT RX et appuyez sur 8 pour l’activer. Incompatible avec F4HWN original, ARDF ou Spectre. Aucune émission ni sauvegarde VFO/canaux/étalonnage. Pas de sauvegarde requise pour cet accord temporaire ; les écritures persistantes conservent leurs protections.|Nur für das Bricohams-Satellitenabbild mit CAT v1: SAT RX öffnen und am Gerät 8 drücken. Nicht mit originalem F4HWN, ARDF oder Spektrum kompatibel. Sendet nicht und speichert keine VFO/Kanäle/Kalibrierung. Temporäres Abstimmen benötigt keine Sicherung; dauerhaftes Schreiben behält den Schutz.
Una orden sintoniza RX durante un maximo de 3 segundos sin renovacion. Despues vuelve a la frecuencia nominal de entrada. El seguimiento continuo de un pase visible se inicia desde SAT / pases. Las teclas 4/5/6, 8 o el bloqueo del teclado cancelan CAT; salir restaura el VFO.|A command tunes RX for up to 3 seconds without renewal, then returns to the nominal input frequency. Continuous tracking of a visible pass starts from SAT / passes. Keys 4/5/6, 8 or keypad lock cancel CAT; exiting restores the VFO.|Une commande règle RX pendant 3 secondes maximum sans renouvellement, puis revient à la fréquence nominale d’entrée. Le suivi continu d’un passage visible démarre dans SAT / passages. Les touches 4/5/6, 8 ou le verrouillage clavier annulent CAT ; quitter restaure le VFO.|Ein Befehl stimmt RX ohne Erneuerung maximal 3 Sekunden ab, danach Rückkehr zur nominellen Eingangsfrequenz. Kontinuierliche Nachführung eines sichtbaren Überflugs unter SAT / Überflüge starten. Tasten 4/5/6, 8 oder Tastatursperre beenden CAT; Verlassen stellt VFO wieder her.
Solo imagen ARDF con estadisticas v1. La tecla 8 guarda una observacion manual y el indice de atenuacion para la baliza del turno sincronizado. No detecta ni localiza balizas. Los datos se reinician al entrar de nuevo o cambiar numero/duracion; quedan consultables al salir mientras no reinicies la radio.|ARDF image with statistics v1 only. Key 8 saves a manual observation and attenuation index for the synchronized turn's beacon. Does not detect or locate beacons. Data resets on re-entry or changing number/duration; remains queryable after exiting until the radio restarts.|Image ARDF avec statistiques v1 uniquement. La touche 8 enregistre une observation manuelle et l’indice d’atténuation de la balise du tour synchronisé. Ne détecte ni ne localise les balises. Données réinitialisées à la nouvelle entrée ou au changement nombre/durée ; consultables après sortie tant que la radio ne redémarre pas.|Nur ARDF-Abbild mit Statistik v1. Taste 8 speichert manuelle Beobachtung und Dämpfungsindex für die Bake der synchronisierten Runde. Keine Bakenerkennung oder -ortung. Daten werden bei erneutem Eintritt oder Änderung von Anzahl/Dauer zurückgesetzt; nach Verlassen bis zum Geräteneustart abfragbar.
Sin consulta. Tiempos relativos de la radio, no GPS/UTC. Exporta antes de reiniciar la sesion; indice de ganancia no equivale a dB.|No query. Relative radio times, not GPS/UTC. Export before restarting the session; gain index does not equal dB.|Aucune requête. Temps relatifs de la radio, pas GPS/UTC. Exportez avant de redémarrer la session ; l’indice de gain n’équivaut pas à des dB.|Keine Abfrage. Relative Gerätezeiten, nicht GPS/UTC. Vor Sitzungsneustart exportieren; Verstärkungsindex entspricht nicht dB.
Solo imagen Espectro con transferencia BHSP v1. Guarda presets con 8 en la radio; pausa el barrido con 4 (HOLD), desactiva MULTI y desbloquea el teclado. Exportar/importar conserva los ocho presets en un archivo local, no escribe EEPROM ni calibracion. La importacion reemplaza la tabla RAM completa; exporta antes para conservarla. Cualquier tecla durante la transferencia la interrumpe.|Spectrum image with BHSP v1 transfer only. Save presets with 8 on the radio; pause scanning with 4 (HOLD), disable MULTI and unlock the keypad. Export/import saves the eight presets in a local file, not EEPROM or calibration. Import replaces the entire RAM table; export first to preserve it. Any key during transfer interrupts it.|Image Spectre avec transfert BHSP v1 uniquement. Enregistrez les préréglages avec 8 ; mettez le balayage en pause avec 4 (HOLD), désactivez MULTI et déverrouillez le clavier. Export/import conserve les huit préréglages dans un fichier local, sans écriture EEPROM ni étalonnage. L’importation remplace toute la table RAM ; exportez-la d’abord. Toute touche interrompt le transfert.|Nur Spektrum-Abbild mit BHSP-v1-Übertragung. Voreinstellungen am Gerät mit 8 speichern; Suchlauf mit 4 (HOLD) pausieren, MULTI deaktivieren und Tastatur entsperren. Export/Import speichert acht Voreinstellungen in lokaler Datei, schreibt weder EEPROM noch Kalibrierung. Import ersetzt ganze RAM-Tabelle; vorher exportieren. Jeder Tastendruck unterbricht die Übertragung.
Sin transferencia. Al salir/apagar se pierde la tabla RAM; conserva el archivo para recuperarla. Importar no sintoniza ni reanuda el barrido: 9 recupera un preset y 4 reanuda.|No transfer. Exiting/powering off loses the RAM table; keep the file to recover it. Import does not tune or resume scanning: 9 recalls a preset and 4 resumes.|Aucun transfert. Quitter/éteindre perd la table RAM ; conservez le fichier pour la récupérer. L’importation ne règle pas la fréquence et ne reprend pas le balayage : 9 rappelle un préréglage et 4 reprend.|Keine Übertragung. Beim Verlassen/Ausschalten geht RAM-Tabelle verloren; Datei zur Wiederherstellung behalten. Import stimmt nicht ab und setzt Suchlauf nicht fort: 9 ruft Voreinstellung ab, 4 setzt fort.
Escrituras solo tras respaldo completo. La copia Flash requiere una compilacion con lectura fisica 0x0738 y CRC 0x073e; el nombre Labs o la version no lo garantizan. Main es la aplicacion base inicializada por el firmware, no el bootloader.|Writing only after a full backup. Flash backup requires a build with physical read 0x0738 and CRC 0x073e; the Labs name or version does not guarantee them. Main is the base application initialized by firmware, not the bootloader.|Écriture uniquement après sauvegarde complète. La sauvegarde Flash exige une compilation avec lecture physique 0x0738 et CRC 0x073e ; le nom Labs ou la version ne le garantit pas. Main est l’application de base initialisée par le firmware, pas le bootloader.|Schreiben nur nach vollständiger Sicherung. Flash-Sicherung erfordert einen Build mit physischem Lesen 0x0738 und CRC 0x073e; Name Labs oder Version garantieren dies nicht. Main ist die durch Firmware initialisierte Basisanwendung, nicht der Bootloader.
Solo se preparan imagenes F4HWN v6.x o candidatas Bricohams (Scout ARDF, MILI Admin/User) con vectores PY32 validos. Karina V1, stock y versiones antiguas no se habilitan para slots. Las candidatas son BETA sin prueba de arranque en radio. La validacion estructural no acredita autenticidad ni compatibilidad fisica.|Only F4HWN v6.x images or Bricohams candidates (Scout ARDF, MILI Admin/User) with valid PY32 vectors are prepared. Karina V1, stock and old versions are not enabled for slots. Candidates are BETA with no boot test on a radio. Structural validation does not prove authenticity or physical compatibility.|Seules les images F4HWN v6.x ou les candidates Bricohams (Scout ARDF, MILI Admin/User) avec vecteurs PY32 valides sont préparées. Karina V1, versions d’usine et anciennes versions ne sont pas autorisés en slots. Les candidates sont BETA sans test de démarrage sur radio. La validation structurelle ne prouve ni authenticité ni compatibilité physique.|Nur F4HWN-v6.x-Abbilder oder Bricohams-Kandidaten (Scout ARDF, MILI Admin/User) mit gültigen PY32-Vektoren werden vorbereitet. Karina V1, Werks- und alte Versionen sind nicht für Slots freigegeben. Kandidaten sind BETA ohne Startprüfung am Funkgerät. Strukturprüfung belegt weder Echtheit noch physische Kompatibilität.
Cambiar firmware: MENU al encender y seleccion en la radio. Cambiar solo banco: SetCfg en la radio. No se inventa un comando remoto para estas acciones. No se implementa flash DFU ni restauracion de calibracion.|Change firmware: MENU at power-on and selection on the radio. Change bank only: SetCfg on the radio. No remote command is invented for these actions. DFU flashing and calibration restore are not implemented here.|Changer de firmware : MENU à l’allumage et sélection sur la radio. Changer de banque seule : SetCfg sur la radio. Aucune commande distante inventée pour ces actions. Flashage DFU et restauration d’étalonnage non implémentés ici.|Firmware wechseln: MENU beim Einschalten und Auswahl am Gerät. Nur Bank wechseln: SetCfg am Gerät. Keine erfundenen Fernbefehle für diese Aktionen. DFU-Flashen und Kalibrierungswiederherstellung sind hier nicht implementiert.
Apps (APRS, SSTV, sondas, CW, caza del zorro...) en los huecos de la Flash externa. Solo las ejecuta la edicion Labs y cada una exige un nivel de API minimo: usa las de la misma version que el firmware arrancado. Una app es codigo nativo con acceso total a la radio; instala solo las que conozcas. No toca canales, ajustes, calibracion ni firmware.|Apps (APRS, SSTV, probes, CW, fox hunting…) in external Flash positions. Only the Labs edition runs them and each requires a minimum API level: use apps from the same version as booted firmware. An app is native code with full radio access; install only apps you trust. Does not alter channels, settings, calibration or firmware.|Applications (APRS, SSTV, sondes, CW, chasse au renard…) dans la Flash externe. Seule l’édition Labs les exécute, chacune exige un niveau API minimum : utilisez la même version que le firmware démarré. Une application est du code natif avec accès total à la radio ; n’installez que celles que vous connaissez. Ne modifie ni canaux, ni réglages, ni étalonnage, ni firmware.|Apps (APRS, SSTV, Sonden, CW, Fuchsjagd…) auf externen Flash-Plätzen. Nur Labs führt sie aus; jede benötigt Mindest-API: Apps derselben Version wie die gestartete Firmware nutzen. Eine App ist nativer Code mit vollem Gerätezugriff; nur bekannte Apps installieren. Ändert keine Kanäle, Einstellungen, Kalibrierung oder Firmware.
Se copia y verifica el destino antes de borrar el origen. No se intercambian huecos ocupados: usa un hueco vacio intermedio. Una interrupcion puede dejar dos copias; consulta los huecos antes de reintentar.|The destination is copied and verified before erasing the source. Occupied positions cannot be swapped: use an empty intermediate position. An interruption may leave two copies; query positions before retrying.|La destination est copiée et vérifiée avant effacement de la source. Pas d’échange d’emplacements occupés : utilisez un emplacement vide intermédiaire. Une interruption peut laisser deux copies ; consultez les emplacements avant de réessayer.|Ziel wird vor dem Löschen der Quelle kopiert und geprüft. Belegte Plätze nicht direkt tauschbar: leeren Zwischenplatz nutzen. Unterbrechung kann zwei Kopien hinterlassen; vor erneutem Versuch Plätze abfragen.
Configuracion F4HWN v6-v8 de 41344 bytes del banco activo (1024 memorias). Importa PMR, repetidores y memorias SAT FM desde el panel de preparacion usando una plantilla FM. Todo se anade solo RX, sin tonos ni senalizacion DTMF heredados; nombres limitados a 10 caracteres.|41344-byte F4HWN v6-v8 configuration from the active bank (1024 memories). Import PMR, repeaters and FM SAT memories from the staging panel using an FM template. Everything is added RX only, without inherited tones or DTMF signaling; names limited to 10 characters.|Configuration F4HWN v6-v8 de 41344 octets de la banque active (1024 mémoires). Importez PMR, répéteurs et mémoires SAT FM depuis le panneau de préparation avec un modèle FM. Tout est ajouté en RX seul, sans tonalités ni signalisation DTMF héritées ; noms limités à 10 caractères.|41344-Byte-F4HWN-v6-v8-Konfiguration der aktiven Bank (1024 Speicher). PMR, Relais und FM-SAT-Speicher über Vorbereitung mit FM-Vorlage importieren. Alles nur RX ohne übernommene Töne oder DTMF-Signalisierung; Namen maximal 10 Zeichen.
La lectura y la edicion local no necesitan permiso de escritura. Escribir exige respaldo Flash completo verificado; en v6.0 queda bloqueado. No cambia de banco, no borra slots y no modifica calibracion. No equivale a seguimiento SAT nativo.|Reading and local editing do not require write permission. Writing requires a verified full Flash backup; blocked on v6.0. Does not change banks, erase slots or modify calibration. Not equivalent to native SAT tracking.|La lecture et la modification locale ne nécessitent pas d’autorisation d’écriture. L’écriture exige une sauvegarde Flash complète vérifiée ; bloquée en v6.0. Ne change pas de banque, n’efface pas de slots et ne modifie pas l’étalonnage. N’équivaut pas au suivi SAT natif.|Lesen und lokales Bearbeiten benötigen keine Schreibfreigabe. Schreiben erfordert geprüfte vollständige Flash-Sicherung; bei v6.0 gesperrt. Kein Bankwechsel, Slot-Löschen oder Kalibrierungsänderung. Entspricht keiner nativen SAT-Nachführung.
Backup lee de nuevo el banco activo y guarda una copia original, sin reemplazar tu edicion local. No es una copia Flash completa. Restore prepara las memorias del archivo sobre el banco leido, conserva sus ajustes y exige la misma version. Puede recuperar canales con TX habilitada: revisalos antes de escribir. No cambia slots, apps ni calibracion.|Backup rereads the active bank and saves an original copy without replacing your local edits. Not a full Flash backup. Restore stages file memories over the read bank, keeps its settings and requires the same version. May recover TX-enabled channels: review before writing. Does not change slots, apps or calibration.|Backup relit la banque active et sauvegarde une copie originale sans remplacer votre modification locale. Ce n’est pas une sauvegarde Flash complète. Restore prépare les mémoires du fichier sur la banque lue, conserve ses réglages et exige la même version. Peut récupérer des canaux avec TX activé : vérifiez avant écriture. Ne change ni slots, ni applications, ni étalonnage.|Backup liest aktive Bank erneut und sichert das Original ohne lokale Bearbeitung zu ersetzen. Keine vollständige Flash-Sicherung. Restore bereitet Dateispeicher auf gelesener Bank vor, behält deren Einstellungen und erfordert dieselbe Version. Kann TX-aktive Kanäle wiederherstellen: vor Schreiben prüfen. Keine Änderung von Slots, Apps oder Kalibrierung.
Las listas son numeros nativos del firmware, no zonas DMR. Cada memoria pertenece a una lista; 25 participa en todas. Los nombres de zona/geografia se muestran en el informe de importacion, no se escriben como nombres de lista.|Lists are native firmware numbers, not DMR zones. Each memory belongs to one list; 25 participates in all. Zone/geographical names appear in the import report, not written as list names.|Les listes sont des numéros natifs du firmware, pas des zones DMR. Chaque mémoire appartient à une liste ; 25 participe à toutes. Les noms de zone/géographie figurent dans le rapport d’importation, pas comme noms de listes.|Listen sind native Firmware-Nummern, keine DMR-Zonen. Jeder Speicher gehört zu einer Liste; 25 nimmt an allen teil. Zonen-/Geonamen erscheinen im Importbericht, werden nicht als Listennamen geschrieben.
Al conectar se inicia automaticamente la copia de calibracion y codeplug estandar de 128 KiB. En MK22 y SERIAL el firmware MCU original no se puede respaldar de forma integral con el protocolo verificado actual: la copia es parcial y bloquea posteriores operaciones de radio, incluso lecturas adicionales. En STM32 con OpenGD77 la copia completa incluye ademas calibracion de fabrica, Flash SPI y ROM MCU. El archivo de la copia se abre para edicion offline. No incluye canales extendidos 1025+.|Connecting automatically starts calibration and standard 128 KiB codeplug backup. On MK22 and SERIAL the original MCU firmware cannot be fully backed up with the current verified protocol: the backup is partial and blocks subsequent radio operations, including additional reads. On STM32 with OpenGD77 the full backup also includes factory calibration, SPI flash and MCU ROM. The backup file opens for offline editing. Does not include extended channels 1025+.|La connexion lance automatiquement la sauvegarde de l’étalonnage et du codeplug standard 128 KiB. Sur MK22 et SERIAL, le firmware MCU original ne peut pas être intégralement sauvegardé avec le protocole vérifié actuel : la copie est partielle et bloque les opérations radio ultérieures, même les lectures supplémentaires. Sur STM32 avec OpenGD77, la sauvegarde complète inclut aussi l’étalonnage d’usine, la Flash SPI et la ROM MCU. Le fichier s’ouvre pour modification hors ligne. Sans canaux étendus 1025+.|Beim Verbinden startet automatisch die Sicherung von Kalibrierung und Standard-128-KiB-Codeplug. Bei MK22 und SERIAL lässt sich die originale MCU-Firmware mit dem aktuell geprüften Protokoll nicht vollständig sichern: Teilsicherung sperrt weitere Geräteaktionen einschließlich weiterer Lesezugriffe. Bei STM32 mit OpenGD77 enthält die vollständige Sicherung zusätzlich Werkskalibrierung, SPI-Flash und MCU-ROM. Sicherungsdatei wird offline bearbeitet. Erweiterte Kanäle 1025+ nicht enthalten.
Se preservan los campos no editados. No se crean canales con valores arbitrarios. Las frecuencias se validan como BCD, no como autorizacion legal para transmitir.|Unedited fields are preserved. Channels with arbitrary values are not created. Frequencies are validated as BCD, not as legal authorization to transmit.|Les champs non modifiés sont conservés. Aucun canal à valeurs arbitraires créé. Les fréquences sont validées comme BCD, pas comme autorisation légale d’émettre.|Unbearbeitete Felder bleiben erhalten. Keine Kanäle mit beliebigen Werten. Frequenzen werden als BCD geprüft, nicht als rechtliche Sendegenehmigung.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Herramientas nativas F4HWN v6.x. Toda escritura exige respaldo completo de esta sesion y relectura. Restore de calibracion o Flash revoca el permiso: desconecta y crea una copia nueva despues. Ninguna accion reinicia la radio.|Native F4HWN v6.x tools. Every write requires a full backup from this session and read-back verification. Restoring calibration or Flash revokes permission: disconnect and create a new backup afterward. No action restarts the radio.|Outils natifs F4HWN v6.x. Toute écriture exige une sauvegarde complète de cette session et une relecture. Restaurer l’étalonnage ou la Flash révoque l’autorisation : déconnectez-vous puis créez une nouvelle sauvegarde. Aucune action ne redémarre la radio.|Native F4HWN-v6.x-Werkzeuge. Jedes Schreiben erfordert vollständige Sicherung dieser Sitzung und Rücklesen. Kalibrierungs- oder Flash-Wiederherstellung widerruft die Freigabe: danach trennen und neu sichern. Keine Aktion startet das Gerät neu.
Nunca uses calibracion de otra unidad. Un archivo BIN no acredita de que radio procede; verifica tus copias e identidad fisica antes de restaurar.|Never use calibration from another unit. A BIN file does not prove which radio it came from; verify your backups and physical device identity before restoring.|N’utilisez jamais l’étalonnage d’une autre unité. Un fichier BIN ne prouve pas sa radio d’origine ; vérifiez vos sauvegardes et l’identité physique avant restauration.|Niemals Kalibrierung eines anderen Geräts verwenden. Eine BIN-Datei belegt ihre Geräteherkunft nicht; Sicherungen und physische Geräteidentität vor Wiederherstellung prüfen.
PNG de 128 x 64 pixels o BIN F4HWNLGO (1032 bytes). El PNG se convierte a monocromo; transparencia blanca. No cambia el modo de bienvenida ni el logo embebido en el firmware.|128 × 64 pixel PNG or F4HWNLGO BIN (1032 bytes). PNG is converted to monochrome; transparency becomes white. Does not change the welcome mode or logo embedded in firmware.|PNG de 128 × 64 pixels ou BIN F4HWNLGO (1032 octets). Le PNG est converti en monochrome ; transparence blanche. Ne change ni le mode d’accueil ni le logo intégré au firmware.|PNG mit 128 × 64 Pixeln oder F4HWNLGO-BIN (1032 Bytes). PNG wird monochrom konvertiert; Transparenz wird weiß. Ändert weder Begrüßungsmodus noch in Firmware eingebettetes Logo.
Solo firmware con acceso fisico y CRC. Backup puede tardar 10-20 minutos a 38400 baudios. Restore reemplaza canales de todos los bancos, slots, apps y registro RF, pero conserva el sector completo de calibracion de esta unidad. No restaura firmware interno ni bootloader. No es volver a stock.|Only firmware with physical access and CRC. Backup may take 10–20 minutes at 38400 baud. Restore replaces channels in all banks, slots, apps and RF log, but preserves this unit's entire calibration sector. Does not restore internal firmware or bootloader. This is not a return to stock.|Uniquement firmware avec accès physique et CRC. La sauvegarde peut prendre 10–20 minutes à 38400 bauds. La restauration remplace les canaux de toutes les banques, slots, applications et journal RF, mais préserve tout le secteur d’étalonnage de cette unité. Ne restaure ni firmware interne ni bootloader. Ce n’est pas un retour à l’état d’usine.|Nur Firmware mit physischem Zugriff und CRC. Sicherung dauert bei 38400 Baud möglicherweise 10–20 Minuten. Wiederherstellung ersetzt Kanäle aller Bänke, Slots, Apps und RF-Protokoll, erhält aber den gesamten Kalibrierungssektor dieses Geräts. Stellt weder interne Firmware noch Bootloader wieder her. Kein Werkszustand.
Solo para el firmware activo v7/v8: verifica FWA1, CRC y Build ID antes de borrar. No instala en otros slots ni acepta recursos de otra compilacion. Requiere respaldo completo nuevo despues del DFU; al terminar revoca permisos. Un ACK no acredita la prueba fisica de pantalla o arranque.|Only for active v7/v8 firmware: verify FWA1, CRC and Build ID before erasing. Does not install into other slots or accept resources from another build. Requires a new full backup after DFU; revokes permissions when finished. An ACK does not prove a physical display or boot test.|Uniquement pour le firmware actif v7/v8 : vérifiez FWA1, CRC et Build ID avant effacement. N’installe pas dans d’autres slots et n’accepte pas les ressources d’une autre compilation. Nouvelle sauvegarde complète requise après DFU ; autorisations révoquées à la fin. Un ACK ne prouve pas un essai physique d’écran ou de démarrage.|Nur für aktive v7/v8-Firmware: Vor Löschen FWA1, CRC und Build ID prüfen. Keine Installation in andere Slots oder Ressourcen anderer Builds. Neue vollständige Sicherung nach DFU erforderlich; widerruft Freigaben nach Abschluss. ACK belegt keinen physischen Anzeige- oder Starttest.
Flujo destructivo de dos pasos, solo UV-K1 o UV-K5 V3. Exige respaldo completo de la conexion actual. El paso 1 reemplaza Flash externa (slots, todos los bancos, apps y registro RF), conservando el sector de calibracion. El paso 2 graba stock por DFU. No cierres esta pagina entre pasos.|Destructive two-step process, UV-K1 or UV-K5 V3 only. Requires a full backup from the current connection. Step 1 replaces external Flash (slots, all banks, apps and RF log), preserving the calibration sector. Step 2 writes stock firmware via DFU. Do not close this page between steps.|Procédure destructive en deux étapes, UV-K1 ou UV-K5 V3 uniquement. Sauvegarde complète de la connexion actuelle requise. L’étape 1 remplace la Flash externe (slots, toutes banques, applications et journal RF), en conservant le secteur d’étalonnage. L’étape 2 écrit le firmware d’usine par DFU. Ne fermez pas cette page entre les étapes.|Destruktiver Zweischrittprozess, nur UV-K1 oder UV-K5 V3. Vollständige Sicherung der aktuellen Verbindung erforderlich. Schritt 1 ersetzt externen Flash (Slots, alle Bänke, Apps, RF-Protokoll), erhält Kalibrierungssektor. Schritt 2 schreibt Werksfirmware per DFU. Seite zwischen Schritten nicht schließen.
No se redistribuyen imagenes stock aqui. Descarga los dos archivos de la revision oficial fijada y cargalos juntos; se rechazan otros hashes/modelos antes de cualquier borrado.|Stock images are not redistributed here. Download both files from the pinned official revision and load them together; other hashes/models are rejected before any erasing.|Aucune redistribution d’images d’usine ici. Téléchargez les deux fichiers de la révision officielle fixée et chargez-les ensemble ; autres empreintes/modèles rejetés avant tout effacement.|Hier keine Weiterverteilung von Werksabbildern. Beide Dateien der festgelegten offiziellen Revision laden; andere Hashes/Modelle werden vor jedem Löschen abgelehnt.
Protocolo DFU PY32 propio: BIN F4HWN v6.x o paquete v7/v8 FWAT/FWA1 completo, imagen interna hasta 118 KiB. Nunca UV-K5 V1 ni stock arbitrario. SHA-256 y estructura no acreditan autor ni compatibilidad fisica. En v7/v8 es obligatorio instalar los recursos del mismo paquete tras arrancar y crear un respaldo nuevo.|Independent PY32 DFU protocol: F4HWN v6.x BIN or full v7/v8 FWAT/FWA1 package, internal image up to 118 KiB. Never UV-K5 V1 or arbitrary stock. SHA-256 and structure do not prove authorship or physical compatibility. v7/v8 requires resources from the same package after booting and creating a new backup.|Protocole DFU PY32 indépendant : BIN F4HWN v6.x ou paquet v7/v8 FWAT/FWA1 complet, image interne jusqu’à 118 KiB. Jamais UV-K5 V1 ni firmware d’usine arbitraire. SHA-256 et structure ne prouvent ni auteur ni compatibilité physique. En v7/v8, ressources du même paquet obligatoires après démarrage et nouvelle sauvegarde.|Eigenes PY32-DFU-Protokoll: F4HWN-v6.x-BIN oder vollständiges v7/v8-FWAT/FWA1-Paket, internes Abbild bis 118 KiB. Niemals UV-K5 V1 oder beliebige Werksfirmware. SHA-256 und Struktur belegen weder Urheberschaft noch physische Kompatibilität. Bei v7/v8 Ressourcen desselben Pakets nach Start und neuer Sicherung zwingend installieren.
Exige respaldo completo de esta conexion (o, si el firmware no admite la copia de Flash externa, copia parcial verificada de calibracion y configuracion) y confirmacion literal. Reemplaza firmware interno; no sincroniza Main externo, no cambia de slot ni SetCfg y no borra canales/calibracion. El multiboot puede restaurar otra imagen al arrancar: revisa el inventario y comprueba el arranque manual. No garantiza rollback ni recuperacion del estado transitorio.|Requires a full backup from this connection (or, if the firmware cannot back up external Flash, a verified partial copy of calibration and configuration) and literal confirmation. Replaces internal firmware; does not synchronize external Main, change slot or SetCfg, or erase channels/calibration. Multiboot may restore another image at startup: review inventory and check manual boot. Does not guarantee rollback or recovery of transient state.|Sauvegarde complète de cette connexion (ou, si le firmware ne sauvegarde pas la Flash externe, copie partielle vérifiée de l’étalonnage et de la configuration) et confirmation littérale requises. Remplace le firmware interne ; ne synchronise pas Main externe, ne change ni slot ni SetCfg et n’efface pas canaux/étalonnage. Multiboot peut restaurer une autre image au démarrage : vérifiez l’inventaire et le démarrage manuel. Ni rollback ni récupération d’état transitoire garantis.|Vollständige Sicherung dieser Verbindung (oder, falls die Firmware den externen Flash nicht sichern kann, geprüfte Teilkopie von Kalibrierung und Konfiguration) und wörtliche Bestätigung erforderlich. Ersetzt interne Firmware; synchronisiert externes Main nicht, wechselt weder Slot noch SetCfg und löscht keine Kanäle/Kalibrierung. Multiboot kann beim Start ein anderes Abbild wiederherstellen: Bestand und manuellen Start prüfen. Kein garantierter Rollback oder Wiederherstellung flüchtiger Zustände.
Tras preparar, desconecta aqui, entra en DFU manteniendo PTT al encender y usa el boton del paso 2. No cierres esta pagina ni cambies de radio.|After preparing, disconnect here, enter DFU by holding PTT at power-on and use the step 2 button. Do not close this page or switch radios.|Après préparation, déconnectez-vous ici, entrez en DFU en maintenant PTT à l’allumage et utilisez le bouton de l’étape 2. Ne fermez pas cette page et ne changez pas de radio.|Nach Vorbereitung hier trennen, beim Einschalten PTT halten, um DFU zu starten, und Schaltfläche von Schritt 2 nutzen. Seite nicht schließen und Gerät nicht wechseln.
de GitHub Actions, que compila con la toolchain fijada y entrega el .bin con SHA256SUMS. No todas las combinaciones estan probadas y el firmware debe caber en 118 KiB: grabalo en un slot, nunca en Main.|in GitHub Actions, which builds with the pinned toolchain and provides the .bin with SHA256SUMS. Not all combinations are tested and firmware must fit in 118 KiB: write it to a slot, never Main.|de GitHub Actions, qui compile avec la chaîne d’outils fixée et fournit le .bin avec SHA256SUMS. Toutes les combinaisons ne sont pas testées et le firmware doit tenir dans 118 KiB : écrivez-le dans un slot, jamais dans Main.|in GitHub Actions, das mit festgelegter Toolchain baut und .bin mit SHA256SUMS liefert. Nicht alle Kombinationen getestet; Firmware muss in 118 KiB passen: in einen Slot schreiben, niemals in Main.
modulos seleccionados al compilar, no plugins universales. Verificacion de estructura no equivale a prueba fisica. Elige solo las opciones necesarias para tu hardware; las protecciones del protocolo y los respaldos siguen siendo obligatorios.|modules selected at build time, not universal plugins. Structural verification is not a physical test. Choose only options needed for your hardware; protocol protections and backups remain mandatory.|modules choisis à la compilation, pas des plugins universels. Vérification structurelle ne signifie pas essai physique. Choisissez uniquement les options nécessaires à votre matériel ; protections du protocole et sauvegardes restent obligatoires.|beim Kompilieren gewählte Module, keine universellen Plugins. Strukturprüfung ist kein physischer Test. Nur hardwarebedingt benötigte Optionen wählen; Protokollschutz und Sicherungen bleiben Pflicht.
Base F4HWN v6.1.0, independiente del workflow online anterior. Elige una imagen: no se mezclan estos adaptadores. ARDF incluye ciclos; Satelites aplica Doppler RX manual y CAT RX v1 experimental habilitable con 8, sin TLE/SGP4; Espectro incluye 128 puntos, multipreset RAM, blacklist temporal y VFO-PRO con entrada RX, ganancia manual y busqueda CTCSS/DCS FM opcional (PTT captura, no transmite). No guarda calibracion ni tonos. BETA sin prueba fisica.|F4HWN v6.1.0 base, independent of the online workflow above. Choose one image: these adapters cannot be mixed. ARDF includes cycles; Satellites applies manual RX Doppler and experimental CAT RX v1 enabled with 8, without TLE/SGP4; Spectrum includes 128 points, multiple RAM presets, temporary blacklist and VFO-PRO with RX entry, manual gain and optional FM CTCSS/DCS search (PTT captures, does not transmit). Does not save calibration or tones. BETA without physical testing.|Base F4HWN v6.1.0, indépendante du workflow en ligne ci-dessus. Choisissez une image : adaptateurs non mélangeables. ARDF inclut des cycles ; Satellites applique Doppler RX manuel et CAT RX v1 expérimental activable avec 8, sans TLE/SGP4 ; Spectre inclut 128 points, multipréréglage RAM, liste noire temporaire et VFO-PRO avec saisie RX, gain manuel et recherche CTCSS/DCS FM facultative (PTT capture, n’émet pas). Ne sauvegarde ni étalonnage ni tonalités. BÊTA sans essai physique.|Basis F4HWN v6.1.0, unabhängig vom obigen Online-Workflow. Ein Abbild wählen: Adapter nicht kombinierbar. ARDF enthält Zyklen; Satelliten nutzt manuelles RX-Doppler und experimentelles CAT RX v1, mit 8 aktivierbar, ohne TLE/SGP4; Spektrum bietet 128 Punkte, mehrere RAM-Voreinstellungen, temporäre Sperrliste und VFO-PRO mit RX-Eingabe, manueller Verstärkung und optionaler FM-CTCSS/DCS-Suche (PTT erfasst, sendet nicht). Speichert keine Kalibrierung oder Töne. BETA ohne physischen Test.
Requiere Node.js, Git, toolchain ARM, CMake y Ninja locales. Ajusta la ruta de Fusion61 y usa un destino nuevo si ya existe. Este comando no usa las casillas del catalogo online ni instala nada en la radio.|Requires local Node.js, Git, ARM toolchain, CMake and Ninja. Adjust the Fusion61 path and use a new destination if it already exists. This command does not use online catalog checkboxes or install anything on the radio.|Nécessite Node.js, Git, chaîne ARM, CMake et Ninja en local. Adaptez le chemin Fusion61 et utilisez une nouvelle destination si elle existe déjà. Cette commande n’utilise pas les cases du catalogue en ligne et n’installe rien sur la radio.|Lokales Node.js, Git, ARM-Toolchain, CMake und Ninja erforderlich. Fusion61-Pfad anpassen und neues Ziel wählen, falls bereits vorhanden. Befehl nutzt keine Online-Katalogkästchen und installiert nichts auf dem Gerät.
Radios con F4HWN v7 o v8:|Radios running F4HWN v7 or v8:|Radios avec F4HWN v7 ou v8 :|Funkgeräte mit F4HWN v7 oder v8:
BricoHams v8.0.0 Beta tiene Fusion, satelites, ARDF y espectro. Esos paquetes solo entran en los slots 1 a 4 si la radio ya lleva v7 o v8.|BricoHams v8.0.0 Beta has Fusion, satellites, ARDF and spectrum. Those packages only go into slots 1 to 4 if the radio already runs v7 or v8.|BricoHams v8.0.0 Beta comprend Fusion, satellites, ARDF et spectre. Ces paquets n’entrent dans les slots 1 à 4 que si la radio a déjà v7 ou v8.|BricoHams v8.0.0 Beta enthält Fusion, Satelliten, ARDF und Spektrum. Diese Pakete passen nur in die Slots 1 bis 4, wenn das Funkgerät bereits v7 oder v8 hat.
Paquetes firmados y notas de instalacion|Signed packages and installation notes|Paquets signés et notes d’installation|Signierte Pakete und Installationshinweise
Nueve imagenes derivadas Bricohams Beta con lectura RAW de respaldo y CRC; los perfiles F4 son derivados de compatibilidad, no binarios oficiales intactos. Solo UV-K1 y UV-K5 V3 (PY32); nunca UV-K5 V1. El SHA-256 verifica integridad, no el arranque ni la compatibilidad fisica.|Nine Bricohams Beta derivative images with RAW backup read and CRC; F4 profiles are compatibility derivatives, not intact official binaries. UV-K1 and UV-K5 V3 (PY32) only; never UV-K5 V1. SHA-256 verifies integrity, not boot or physical compatibility.|Neuf images dérivées Bricohams Beta avec lecture RAW de sauvegarde et CRC ; les profils F4 sont des dérivés de compatibilité, pas les binaires officiels intacts. UV-K1 et UV-K5 V3 (PY32) uniquement ; jamais UV-K5 V1. SHA-256 vérifie l’intégrité, pas le démarrage ni la compatibilité physique.|Neun Bricohams-Beta-Derivate mit RAW-Backup-Lesen und CRC; F4-Profile sind Kompatibilitätsderivate, keine unveränderten offiziellen Binärdateien. Nur UV-K1 und UV-K5 V3 (PY32); niemals UV-K5 V1. SHA-256 prüft Integrität, nicht Start oder physische Kompatibilität.
Preparar no escribe. Selecciona despues Instalar aqui en la ranura elegida. No borra CFG, Main ni calibracion. Licencias:|Preparing does not write. Then click Install here on the chosen slot. Does not erase CFG, Main or calibration. Licenses:|Préparer n’écrit pas. Cliquez ensuite sur Installer ici sur le slot choisi. N’efface ni CFG, ni Main, ni étalonnage. Licences :|Vorbereiten schreibt nicht. Danach bei dem gewählten Slot Hier installieren anklicken. Löscht weder CFG, Main noch Kalibrierung. Lizenzen:
Seis apps upstream v6.1.0, sin compilacion. Requieren Labs con ABI 1 y API minima 2; no certificadas por arranque en esta unidad. Una app tiene acceso nativo a la radio: revisar compatibilidad antes de instalar. Preparar no escribe ni ejecuta.|Six upstream v6.1.0 apps, no building needed. Require Labs with ABI 1 and minimum API 2; not boot-certified on this unit. Apps have native radio access: check compatibility before installing. Preparing does not write or execute.|Six applications upstream v6.1.0, sans compilation. Labs avec ABI 1 et API minimum 2 requis ; démarrage non certifié sur cette unité. Accès natif à la radio : vérifiez la compatibilité avant installation. Préparer n’écrit ni n’exécute.|Sechs Upstream-v6.1.0-Apps ohne Kompilieren. Benötigen Labs mit ABI 1 und mindestens API 2; Start an diesem Gerät nicht zertifiziert. Apps haben nativen Gerätezugriff: vor Installation Kompatibilität prüfen. Vorbereiten schreibt nicht und führt nichts aus.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Familias de radio|Radio families|Familles de radios|Gerätefamilien
WebUSB. En Windows, comprueba el controlador WinUSB indicado por el CPS.|WebUSB. On Windows, check the WinUSB driver specified by the CPS.|WebUSB. Sous Windows, vérifiez le pilote WinUSB indiqué par le CPS.|WebUSB. Unter Windows den vom CPS angegebenen WinUSB-Treiber prüfen.
Web Serial. Utiliza el puerto serie USB; no necesita el controlador WinUSB del grupo anterior.|Web Serial. Uses the USB serial port; does not need the previous group's WinUSB driver.|Web Serial. Utilise le port série USB ; ne nécessite pas le pilote WinUSB du groupe précédent.|Web Serial. Nutzt den USB-Seriell-Port; benötigt keinen WinUSB-Treiber der vorherigen Gruppe.
Web Serial. Cable USB-C de datos o cable USB-serie compatible de doble conector.|Web Serial. USB-C data cable or compatible dual-plug USB serial cable.|Web Serial. Câble de données USB-C ou câble USB-série compatible à double connecteur.|Web Serial. USB-C-Datenkabel oder kompatibles USB-Seriell-Kabel mit Doppelstecker.
Web Serial. Comprueba que sea V3 y que use el MCU PY32F071, no una revision anterior.|Web Serial. Verify it is V3 with a PY32F071 MCU, not an earlier revision.|Web Serial. Vérifiez qu’il s’agit d’une V3 avec MCU PY32F071, pas d’une révision antérieure.|Web Serial. Prüfen, dass es V3 mit MCU PY32F071 ist, keine frühere Revision.
Este navegador expone la API requerida; se solicitaran permisos al conectar.|This browser provides the required API; permissions will be requested when connecting.|Ce navigateur fournit l’API requise ; les permissions seront demandées à la connexion.|Dieser Browser stellt die erforderliche API bereit; Berechtigungen werden beim Verbinden angefordert.
La API requerida no esta disponible. Utiliza Chrome o Edge de escritorio en localhost o HTTPS.|The required API is unavailable. Use desktop Chrome or Edge on localhost or HTTPS.|L’API requise n’est pas disponible. Utilisez Chrome ou Edge sur ordinateur en localhost ou HTTPS.|Erforderliche API nicht verfügbar. Desktop-Chrome oder -Edge unter localhost oder HTTPS verwenden.
Comprueba el modelo y el firmware instalado. No instales una imagen destinada a otro equipo.|Check the model and installed firmware. Do not install an image intended for another radio.|Vérifiez le modèle et le firmware installé. N’installez pas d’image destinée à une autre radio.|Modell und installierte Firmware prüfen. Kein Abbild für ein anderes Gerät installieren.
Conecta el cable de datos y enciende la radio normalmente.|Connect the data cable and turn on the radio normally.|Branchez le câble de données et allumez la radio normalement.|Datenkabel anschließen und Gerät normal einschalten.
Abre el CPS y selecciona el mismo grupo de radio elegido aqui.|Open the CPS and select the same radio group selected here.|Ouvrez le CPS et choisissez le même groupe de radios qu’ici.|CPS öffnen und dieselbe hier gewählte Gerätegruppe auswählen.
Pulsa Connect y elige tu dispositivo en el permiso del navegador.|Click Connect and choose your device in the browser permission dialog.|Cliquez sur Connect et choisissez votre appareil dans la demande d’autorisation du navigateur.|Connect anklicken und Gerät im Berechtigungsdialog des Browsers wählen.
Utiliza Read antes de editar y guarda una copia del codeplug original.|Use Read before editing and save a copy of the original codeplug.|Utilisez Read avant de modifier et sauvegardez le codeplug original.|Vor Bearbeitung Read nutzen und Kopie des Original-Codeplugs sichern.
En Channels, crea o edita el nombre, la frecuencia RX y la frecuencia TX.|In Channels, create or edit the name, RX frequency and TX frequency.|Dans Channels, créez ou modifiez le nom, les fréquences RX et TX.|Unter Channels Name, RX- und TX-Frequenz erstellen oder bearbeiten.
Selecciona FM o DMR. Para DMR, revisa Color Code, Time Slot y el contacto.|Select FM or DMR. For DMR, review Color Code, Time Slot and contact.|Choisissez FM ou DMR. Pour DMR, vérifiez Color Code, Time Slot et le contact.|FM oder DMR wählen. Bei DMR Color Code, Time Slot und Kontakt prüfen.
Organiza los canales en Zones y comprueba las frecuencias antes de escribir.|Organize channels in Zones and check frequencies before writing.|Organisez les canaux dans Zones et vérifiez les fréquences avant écriture.|Kanäle in Zones ordnen und Frequenzen vor Schreiben prüfen.
Guarda una copia local. Write modifica la radio: confirma el equipo conectado en el CPS.|Save a local copy. Write modifies the radio: confirm the connected device in the CPS.|Sauvegardez une copie locale. Write modifie la radio : confirmez l’appareil connecté dans le CPS.|Lokale Kopie speichern. Write verändert das Gerät: verbundenes Gerät im CPS bestätigen.
Utiliza Save para guardar el codeplug JSON desde el CPS.|Use Save to save the JSON codeplug from the CPS.|Utilisez Save pour enregistrer le codeplug JSON depuis le CPS.|Save nutzen, um JSON-Codeplug aus dem CPS zu speichern.
Export permite guardar un archivo binario G77; no es un firmware Quansheng.|Export saves a G77 binary file; it is not Quansheng firmware.|Export enregistre un fichier binaire G77 ; ce n’est pas un firmware Quansheng.|Export speichert G77-Binärdatei; keine Quansheng-Firmware.
Para recuperar una configuracion, abre el archivo en el CPS y revisa su compatibilidad antes de escribir.|To recover a configuration, open the file in the CPS and check compatibility before writing.|Pour récupérer une configuration, ouvrez le fichier dans le CPS et vérifiez sa compatibilité avant écriture.|Zur Wiederherstellung Datei im CPS öffnen und Kompatibilität vor Schreiben prüfen.
Haz una copia de calibracion y de los canales. La copia Flash completa requiere una compilacion con lectura fisica y CRC; el nombre Labs o la version no lo garantizan.|Back up calibration and channels. Full Flash backup requires a build with physical read and CRC; the Labs name or version does not guarantee them.|Sauvegardez l’étalonnage et les canaux. La sauvegarde Flash complète exige une compilation avec lecture physique et CRC ; le nom Labs ou la version ne le garantit pas.|Kalibrierung und Kanäle sichern. Vollständige Flash-Sicherung erfordert einen Build mit physischem Lesen und CRC; Name Labs oder Version garantieren dies nicht.
Inicia normalmente con F4HWN compatible. Usa Actualizar ranuras en esta web; no uses DFU para gestionar slots.|Boot normally with compatible F4HWN. Use Refresh slots on this site; do not use DFU to manage slots.|Démarrez normalement avec F4HWN compatible. Utilisez Actualiser les emplacements sur ce site ; n’utilisez pas DFU pour gérer les slots.|Normal mit kompatiblem F4HWN starten. Auf dieser Website Slots aktualisieren nutzen; Slots nicht per DFU verwalten.
Elige un firmware F4HWN estable v6.x compatible, un slot del 1 al 4 y, opcionalmente, un nombre de hasta 15 caracteres.|Choose compatible stable F4HWN v6.x firmware, a slot from 1 to 4 and optionally a name up to 15 characters.|Choisissez un firmware F4HWN stable v6.x compatible, un slot de 1 à 4 et un nom facultatif de 15 caractères maximum.|Kompatible stabile F4HWN-v6.x-Firmware, Slot 1 bis 4 und optional Namen bis 15 Zeichen wählen.
Instalar aqui borra, escribe y verifica el slot. No desconectes el cable. El limite de imagen por slot es 118 KiB.|Install here erases, writes and verifies the slot. Do not disconnect the cable. The image limit per slot is 118 KiB.|Installer ici efface, écrit et vérifie le slot. Ne débranchez pas le câble. La limite d’image par slot est 118 KiB.|Hier installieren löscht, schreibt und prüft den Slot. Kabel nicht trennen. Abbildgrenze pro Slot: 118 KiB.
Para cambiar de firmware, apaga y enciende manteniendo solo MENU (M), no PTT. Selecciona el slot y confirma dos veces con M.|To change firmware, turn off and on holding only MENU (M), not PTT. Select the slot and confirm twice with M.|Pour changer de firmware, éteignez et rallumez en maintenant uniquement MENU (M), pas PTT. Choisissez le slot et confirmez deux fois avec M.|Für Firmwarewechsel aus- und einschalten, dabei nur MENU (M) halten, nicht PTT. Slot wählen und zweimal mit M bestätigen.
Main (M) esta protegido. No apagues durante Init Main ni durante Writing / Verify.|Main (M) is protected. Do not power off during Init Main or Writing / Verify.|Main (M) est protégé. N’éteignez pas pendant Init Main ni Writing / Verify.|Main (M) ist geschützt. Während Init Main oder Writing / Verify nicht ausschalten.
Por defecto, Main utiliza CFG M y los slots 1 a 4 utilizan CFG 1 a CFG 4.|By default, Main uses CFG M and slots 1 to 4 use CFG 1 to CFG 4.|Par défaut, Main utilise CFG M et les slots 1 à 4 utilisent CFG 1 à CFG 4.|Standardmäßig nutzt Main CFG M und Slots 1 bis 4 nutzen CFG 1 bis CFG 4.
Cada banco conserva sus canales, nombres, VFO, listas de escaneo y ajustes. La calibracion y otros recursos son compartidos.|Each bank keeps its channels, names, VFO, scan lists and settings. Calibration and other resources are shared.|Chaque banque conserve ses canaux, noms, VFO, listes de balayage et réglages. L’étalonnage et d’autres ressources sont partagés.|Jede Bank behält Kanäle, Namen, VFO, Scanlisten und Einstellungen. Kalibrierung und andere Ressourcen werden gemeinsam genutzt.
Para cambiar solo de configuracion, abre SetCfg en el menu de la propia radio, elige un banco y confirma con M dos veces.|To change configuration only, open SetCfg in the radio's menu, choose a bank and confirm twice with M.|Pour changer uniquement de configuration, ouvrez SetCfg dans le menu de la radio, choisissez une banque et confirmez deux fois avec M.|Für reinen Konfigurationswechsel SetCfg im Gerätemenü öffnen, Bank wählen und zweimal mit M bestätigen.
SetCfg carga el banco sin cambiar de firmware ni reiniciar. Comprueba las etiquetas SLOT y CFG en SysInf.|SetCfg loads the bank without changing firmware or restarting. Check SLOT and CFG labels in SysInf.|SetCfg charge la banque sans changer de firmware ni redémarrer. Vérifiez les étiquettes SLOT et CFG dans SysInf.|SetCfg lädt die Bank ohne Firmwarewechsel oder Neustart. SLOT- und CFG-Angaben in SysInf prüfen.
El cambio persiste al apagar, pero seleccionar un firmware desde Multiboot vuelve a asociarlo con su banco predeterminado.|The change persists after power-off, but selecting firmware from Multiboot reassociates it with its default bank.|Le changement persiste à l’extinction, mais choisir un firmware dans Multiboot rétablit l’association avec sa banque par défaut.|Änderung bleibt nach Ausschalten erhalten, aber Firmwarewahl in Multiboot ordnet wieder deren Standardbank zu.
Erase FW no elimina el banco de configuracion. No confundas borrar firmware con restablecer ajustes.|Erase FW does not delete the configuration bank. Do not confuse erasing firmware with resetting settings.|Erase FW ne supprime pas la banque de configuration. Ne confondez pas effacer le firmware et réinitialiser les réglages.|Erase FW löscht die Konfigurationsbank nicht. Firmwarelöschen nicht mit Zurücksetzen von Einstellungen verwechseln.
Calibration guarda datos especificos de tu unidad. No restaures la calibracion de otra radio.|Calibration saves data specific to your unit. Do not restore another radio's calibration.|Calibration sauvegarde les données propres à votre unité. Ne restaurez pas l’étalonnage d’une autre radio.|Calibration speichert gerätespezifische Daten. Keine Kalibrierung eines anderen Geräts wiederherstellen.
Una imagen CHIRP guarda los canales y ajustes que entiende su driver; no sustituye la copia de calibracion.|A CHIRP image saves channels and settings understood by its driver; it does not replace a calibration backup.|Une image CHIRP sauvegarde les canaux et réglages compris par son pilote ; elle ne remplace pas une sauvegarde d’étalonnage.|CHIRP-Abbild speichert vom Treiber unterstützte Kanäle und Einstellungen; kein Ersatz für Kalibrierungssicherung.
External Flash requiere una compilacion con lectura fisica y CRC. Su restauracion preserva la calibracion ya presente en el equipo de destino.|External Flash requires a build with physical read and CRC. Its restoration preserves calibration already present on the destination radio.|External Flash exige une compilation avec lecture physique et CRC. Sa restauration préserve l’étalonnage déjà présent sur la radio cible.|External Flash erfordert einen Build mit physischem Lesen und CRC. Wiederherstellung erhält die bereits im Zielgerät vorhandene Kalibrierung.
DFU se utiliza para Flash Firmware: radio apagada, manten PTT al encender y sueltalo antes de conectar el cable.|DFU is used for Flash Firmware: with radio off, hold PTT while powering on and release it before connecting the cable.|DFU sert à Flash Firmware : radio éteinte, maintenez PTT à l’allumage puis relâchez avant de brancher le câble.|DFU dient Flash Firmware: Gerät ausschalten, PTT beim Einschalten halten und vor Kabelanschluss loslassen.
Nunca coloques firmware stock o v5.x en slots Multiboot: puede impedir volver al selector.|Never put stock or v5.x firmware in Multiboot slots: it may prevent returning to the selector.|Ne placez jamais de firmware d’usine ou v5.x dans les slots Multiboot : cela peut empêcher le retour au sélecteur.|Niemals Werks- oder v5.x-Firmware in Multiboot-Slots legen: Rückkehr zur Auswahl könnte unmöglich werden.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Descargar firmware de fuentes oficiales|Download firmware from official sources|Télécharger le firmware depuis les sources officielles|Firmware aus offiziellen Quellen herunterladen
Solo publicaciones estables: Armel F4HWN y reald ARDF (GitHub Releases), y OpenGD77 (servidor oficial). Quansheng incluye el historial reconocido con SHA-256 publicado; ARDF, SA818 y F4HWN salvo la v6 son solo descarga, no imagenes para slots; v7 y v8 se instalan por DFU junto con sus recursos externos. Sin mirrors ni versiones de desarrollo. Descargar no escribe en la radio ni sustituye un respaldo.|Stable releases only: Armel F4HWN and reald ARDF (GitHub Releases), and OpenGD77 (official server). Quansheng includes recognized history with published SHA-256; ARDF, SA818 and every F4HWN except v6 are download-only, not slot images; v7 and v8 are installed over DFU together with their external resources. No mirrors or development versions. Downloading does not write to the radio or replace a backup.|Versions stables uniquement : Armel F4HWN et reald ARDF (GitHub Releases), et OpenGD77 (serveur officiel). Quansheng inclut l’historique reconnu avec SHA-256 publié ; ARDF, SA818 et F4HWN, sauf la v6, sont en téléchargement seul, pas des images pour slots ; v7 et v8 s’installent par DFU avec leurs ressources externes. Aucun miroir ni version de développement. Télécharger n’écrit pas sur la radio et ne remplace pas une sauvegarde.|Nur stabile Veröffentlichungen: Armel F4HWN und reald ARDF (GitHub Releases) sowie OpenGD77 (offizieller Server). Quansheng enthält bekannte Historie mit veröffentlichtem SHA-256; ARDF, SA818 und F4HWN außer v6 nur zum Download, nicht für Slots; v7 und v8 werden per DFU zusammen mit ihren externen Ressourcen installiert. Keine Spiegel oder Entwicklungsversionen. Download schreibt nicht ins Gerät und ersetzt keine Sicherung.
Consultar modelos oficiales|Query official models|Consulter les modèles officiels|Offizielle Modelle abfragen
Consultar versiones estables|Query stable releases|Consulter les versions stables|Stabile Versionen abfragen
No se ha consultado ninguna fuente. MD-380, DM-32 y UV008 no se ofrecen: fuente de activos no confirmada.|No sources queried. MD-380, DM-32 and UV008 are not offered: asset source unconfirmed.|Aucune source consultée. MD-380, DM-32 et UV008 non proposés : source des fichiers non confirmée.|Keine Quelle abgefragt. MD-380, DM-32 und UV008 nicht angeboten: Dateiquelle unbestätigt.
He comprobado el modelo, la revision y la variante. La descarga no demuestra compatibilidad con mi unidad.|I have checked the model, revision and variant. Downloading does not prove compatibility with my unit.|J’ai vérifié le modèle, la révision et la variante. Le téléchargement ne prouve pas la compatibilité avec mon unité.|Ich habe Modell, Revision und Variante geprüft. Download belegt keine Kompatibilität mit meinem Gerät.
Descargar en la fuente oficial ↗|Download from official source ↗|Télécharger depuis la source officielle ↗|Von offizieller Quelle herunterladen ↗
Cargar el archivo descargado|Load downloaded file|Charger le fichier téléchargé|Heruntergeladene Datei laden
Descargar y verificar|Download and verify|Télécharger et vérifier|Herunterladen und prüfen
Guardar manifiesto SHA-256|Save SHA-256 manifest|Enregistrer le manifeste SHA-256|SHA-256-Manifest speichern
Preparar imagen para slot (sin escribir)|Prepare slot image (no writing)|Préparer l’image pour un slot (sans écrire)|Slot-Abbild vorbereiten (ohne Schreiben)
Selecciona firmware y variante|Select firmware and variant|Choisissez le firmware et la variante|Firmware und Variante auswählen
Ver publicacion original|View original release|Voir la publication originale|Originalveröffentlichung ansehen
Imagen preparada, NO escrita. La instalacion sigue requiriendo respaldo automatico completo y confirmacion.|Image prepared, NOT written. Installation still requires a full automatic backup and confirmation.|Image préparée, NON écrite. L’installation exige toujours une sauvegarde automatique complète et une confirmation.|Abbild vorbereitet, NICHT geschrieben. Installation erfordert weiterhin vollständige automatische Sicherung und Bestätigung.
Backup / Restore calibracion|Calibration backup / restore|Sauvegarde / restauration de l’étalonnage|Kalibrierung sichern / wiederherstellen
Quansheng es analogico: no admite contactos DMR. Puedes anadir canales FM a la configuracion F4HWN v6 abierta, o exportar CSV CHIRP. Escritura Beta solo con respaldo Flash completo; v6.0 permanece en solo lectura. SAT se prepara como memorias FM, no como lista orbital nativa.|Quansheng is analog: DMR contacts are not supported. Add FM channels to the open F4HWN v6 configuration or export CHIRP CSV. Beta writing only with full Flash backup; v6.0 remains read-only. SAT is prepared as FM memories, not a native orbital list.|Quansheng est analogique : aucun contact DMR. Ajoutez des canaux FM à la configuration F4HWN v6 ouverte ou exportez CSV CHIRP. Écriture Bêta uniquement avec sauvegarde Flash complète ; v6.0 reste en lecture seule. SAT est préparé en mémoires FM, pas en liste orbitale native.|Quansheng ist analog: keine DMR-Kontakte. FM-Kanäle zur offenen F4HWN-v6-Konfiguration hinzufügen oder CHIRP-CSV exportieren. Beta-Schreiben nur mit vollständiger Flash-Sicherung; v6.0 bleibt schreibgeschützt. SAT wird als FM-Speicher vorbereitet, nicht als native Orbitalliste.
Anade contactos privados (max. 1024 en total), canales y satelites (lista SAT, max. 25) a tu binario estandar abierto. No es la base masiva de indicativos DMR. Se preservan los registros existentes. Escribir en la radio sigue bloqueado sin respaldo MCU completo.|Add private contacts (max. 1024 total), channels and satellites (SAT list, max. 25) to your open standard binary. Not the bulk DMR call sign database. Existing records are preserved. Writing to the radio remains blocked without a full MCU backup.|Ajoutez des contacts privés (max. 1024 au total), canaux et satellites (liste SAT, max. 25) au binaire standard ouvert. Ce n’est pas la base massive d’indicatifs DMR. Les enregistrements existants sont conservés. L’écriture radio reste bloquée sans sauvegarde MCU complète.|Private Kontakte (max. 1024 insgesamt), Kanäle und Satelliten (SAT-Liste, max. 25) zur offenen Standard-Binärdatei hinzufügen. Keine DMR-Rufzeichen-Massendatenbank. Vorhandene Einträge bleiben erhalten. Schreiben ins Gerät bleibt ohne vollständige MCU-Sicherung gesperrt.
. Sigue las instrucciones del README; es una base distinta del catalogo online v6.3.0, no Karina. Los artefactos locales se comprueban tambien en el formulario inferior.|. Follow the README instructions; this is a different base from the online v6.3.0 catalog, not Karina. Local artifacts are also checked in the form below.|. Suivez les instructions du README ; base différente du catalogue en ligne v6.3.0, pas Karina. Les artefacts locaux sont aussi vérifiés dans le formulaire ci-dessous.|. README-Anleitung befolgen; andere Basis als Online-Katalog v6.3.0, nicht Karina. Lokale Artefakte werden auch im Formular unten geprüft.
Elige una edicion de F4HWN {0} y activa o desactiva funciones. Se genera la peticion para el workflow|Choose an F4HWN {0} edition and enable or disable features. A request is generated for the workflow|Choisissez une édition F4HWN {0} et activez ou désactivez les fonctions. Une demande est générée pour le workflow|F4HWN-Ausgabe {0} wählen und Funktionen aktivieren oder deaktivieren. Anforderung wird für den Workflow erstellt
{0} bytes · SHA-256 {1} · No validado mediante arranque en esta unidad.|{0} bytes · SHA-256 {1} · Not validated by booting on this unit.|{0} octets · SHA-256 {1} · Non validé par démarrage sur cette unité.|{0} Bytes · SHA-256 {1} · Nicht durch Start an diesem Gerät validiert.
Sin conexión. Al conectar comenzara el respaldo automatico.|Disconnected. Automatic backup starts when connecting.|Déconnecté. La sauvegarde automatique commencera à la connexion.|Nicht verbunden. Automatische Sicherung beginnt beim Verbinden.
Escritura bloqueada: respaldo o conexion invalidados. Reconecta para crear una nueva copia.|Writing blocked: backup or connection invalidated. Reconnect to create a new backup.|Écriture bloquée : sauvegarde ou connexion invalidée. Reconnectez-vous pour créer une nouvelle sauvegarde.|Schreiben gesperrt: Sicherung oder Verbindung ungültig. Neu verbinden und Sicherung erstellen.
Pausando visor antes de la operacion...|Pausing viewer before the operation…|Mise en pause de la visualisation avant l’opération…|Anzeige wird vor dem Vorgang pausiert…
Visor pausado. La ultima captura no es una imagen en directo.|Viewer paused. The last capture is not a live image.|Visualisation en pause. La dernière capture n’est pas une image en direct.|Anzeige pausiert. Letzte Aufnahme ist kein Livebild.
Todavia no hay copias.|No backups yet.|Aucune sauvegarde pour le moment.|Noch keine Sicherungen.
Exportar copia + manifiesto|Export backup + manifest|Exporter la sauvegarde + manifeste|Sicherung + Manifest exportieren
Esperando LCD y registro RF del firmware...|Waiting for firmware LCD and RF log…|En attente du LCD et du journal RF du firmware…|Warte auf LCD und RF-Protokoll der Firmware…
Orden de reinicio enviada, sin ACK. Puerto cerrado; verifica el arranque y reconecta para respaldar.|Restart command sent, no ACK. Port closed; check boot and reconnect to back up.|Commande de redémarrage envoyée, sans ACK. Port fermé ; vérifiez le démarrage et reconnectez-vous pour sauvegarder.|Neustartbefehl gesendet, ohne ACK. Port geschlossen; Start prüfen und zum Sichern neu verbinden.
Esperando respuesta CAT...|Waiting for CAT response…|En attente d’une réponse CAT…|Warte auf CAT-Antwort…
Consultando instantanea ARDF...|Querying ARDF snapshot…|Consultation de l’instantané ARDF…|ARDF-Schnappschuss wird abgefragt…
Transferencia en curso; no pulses teclas en la radio.|Transfer in progress; do not press keys on the radio.|Transfert en cours ; n’appuyez pas sur les touches de la radio.|Übertragung läuft; keine Tasten am Gerät drücken.
{0} de {1} registros recibidos. Sin fechas UTC ni valores RF calibrados.|{0} of {1} records received. No UTC dates or calibrated RF values.|{0} sur {1} enregistrements reçus. Sans dates UTC ni valeurs RF étalonnées.|{0} von {1} Einträgen empfangen. Keine UTC-Zeitangaben oder kalibrierten RF-Werte.
{0} contactos seleccionados (se conservan entre paginas).|{0} contacts selected (retained across pages).|{0} contacts sélectionnés (conservés entre les pages).|{0} Kontakte ausgewählt (bleiben seitenübergreifend erhalten).
{0} canales preparados. Tonos RX/TX desactivados al importar; TX bloqueada. DMR hereda TS, contacto y lista RX de la plantilla: revisar antes de transmitir.|{0} channels staged. RX/TX tones disabled on import; TX locked. DMR inherits TS, contact and RX list from the template: review before transmitting.|{0} canaux préparés. Tonalités RX/TX désactivées à l’importation ; TX bloquée. DMR hérite TS, contact et liste RX du modèle : vérifier avant émission.|{0} Kanäle vorbereitet. RX-/TX-Töne beim Import deaktiviert; TX gesperrt. DMR übernimmt TS, Kontakt und RX-Liste der Vorlage: vor Senden prüfen.
Datos cambiados: vuelve a calcular los pases antes de exportar.|Data changed: recalculate passes before exporting.|Données modifiées : recalculez les passages avant exportation.|Daten geändert: Überflüge vor Export neu berechnen.
Satelite/proveedor cambiado: actualiza los elementos.|Satellite/provider changed: update the elements.|Satellite/fournisseur modifié : actualisez les éléments.|Satellit/Anbieter geändert: Bahnelemente aktualisieren.
Sin frecuencias consultadas.|No frequencies queried.|Aucune fréquence consultée.|Keine Frequenzen abgefragt.
Perfil guardado solo en este navegador.|Profile saved only in this browser.|Profil enregistré uniquement dans ce navigateur.|Profil nur in diesem Browser gespeichert.
Perfil borrado.|Profile deleted.|Profil supprimé.|Profil gelöscht.
Canal borrado del proyecto; radio intacta.|Channel deleted from project; radio unchanged.|Canal supprimé du projet ; radio inchangée.|Kanal aus Projekt gelöscht; Gerät unverändert.
Editando {0}.|Editing {0}.|Modification de {0}.|{0} wird bearbeitet.
{0} canales anadidos; {1} duplicados. Exporta para conservarlos.|{0} channels added; {1} duplicates. Export to keep them.|{0} canaux ajoutés ; {1} doublons. Exportez pour les conserver.|{0} Kanäle hinzugefügt; {1} Duplikate. Zum Behalten exportieren.
Descarga solicitada: {0}. No es un codeplug RDT nativo.|Download requested: {0}. Not a native RDT codeplug.|Téléchargement demandé : {0}. Pas un codeplug RDT natif.|Download angefordert: {0}. Kein nativer RDT-Codeplug.
Edicion cancelada.|Editing canceled.|Modification annulée.|Bearbeitung abgebrochen.
Canal actualizado (solo RX).|Channel updated (RX only).|Canal mis à jour (RX uniquement).|Kanal aktualisiert (nur RX).
Reemplazar el proyecto actual por el archivo? Exporta antes si quieres conservarlo.|Replace the current project with the file? Export first if you want to keep it.|Remplacer le projet actuel par le fichier ? Exportez-le d’abord pour le conserver.|Aktuelles Projekt durch Datei ersetzen? Zum Behalten zuerst exportieren.
Elimina o exporta primero los canales AM/FM comercial: el perfil seleccionado no tiene esas capacidades confirmadas.|Remove or export AM/broadcast FM channels first: the selected profile does not have those capabilities confirmed.|Supprimez ou exportez d’abord les canaux AM/FM commerciale : ces capacités ne sont pas confirmées pour le profil sélectionné.|AM-/UKW-Rundfunkkanäle zuerst entfernen oder exportieren: Für gewähltes Profil sind diese Fähigkeiten nicht bestätigt.
Elimina primero los canales AM para desactivar esta capacidad.|Remove AM channels first to disable this capability.|Supprimez d’abord les canaux AM pour désactiver cette capacité.|Zum Deaktivieren dieser Fähigkeit zuerst AM-Kanäle entfernen.
Elimina primero los canales FM comerciales para desactivar esta capacidad.|Remove broadcast FM channels first to disable this capability.|Supprimez d’abord les canaux FM commerciales pour désactiver cette capacité.|Zum Deaktivieren dieser Fähigkeit zuerst UKW-Rundfunkkanäle entfernen.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Borrar|Delete|Supprimer|Löschen
Proyecto abierto.|Project opened.|Projet ouvert.|Projekt geöffnet.
Otro AnyTone: capacidades verificadas manualmente|Other AnyTone: manually verified capabilities|Autre AnyTone : capacités vérifiées manuellement|Anderes AnyTone: Fähigkeiten manuell geprüft
{0} canales RX: FM {1}, DMR {2}, AM {3}. {4} DMR con TG pendiente. {5} FM comerciales. Cobertura nacional no certificada; importa repetidores actuales y revisa los datos heredados.|{0} RX channels: FM {1}, DMR {2}, AM {3}. {4} DMR with pending TG. {5} broadcast FM. National coverage not certified; import current repeaters and review inherited data.|{0} canaux RX : FM {1}, DMR {2}, AM {3}. {4} DMR avec TG à définir. {5} FM commerciales. Couverture nationale non certifiée ; importez les répéteurs actuels et vérifiez les données héritées.|{0} RX-Kanäle: FM {1}, DMR {2}, AM {3}. {4} DMR mit ausstehender TG. {5} UKW-Rundfunk. Nationale Abdeckung nicht zertifiziert; aktuelle Relais importieren und übernommene Daten prüfen.
Error: {0}. Proyecto anterior conservado si la importacion no termino.|Error: {0}. Previous project retained if import did not finish.|Erreur : {0}. Projet précédent conservé si l’importation n’a pas abouti.|Fehler: {0}. Vorheriges Projekt bleibt bei nicht abgeschlossenem Import erhalten.
Selecciona modelo exacto|Select exact model|Choisissez le modèle exact|Genaues Modell auswählen
Selecciona la revision exacta y consulta el catalogo estable.|Select the exact revision and query the stable catalog.|Sélectionnez la révision exacte et consultez le catalogue stable.|Genaue Revision wählen und stabilen Katalog abfragen.
No hay una fuente de activos confirmada para la familia seleccionada.|No confirmed asset source for the selected family.|Aucune source de fichiers confirmée pour la famille sélectionnée.|Keine bestätigte Dateiquelle für gewählte Familie.
Modelo cambiado. Consulta de nuevo para evitar mezclar firmware.|Model changed. Query again to avoid mixing firmware.|Modèle modifié. Consultez à nouveau pour éviter de mélanger les firmwares.|Modell geändert. Erneut abfragen, um Firmware nicht zu vermischen.
Consultando fuente oficial...|Querying official source…|Consultation de la source officielle…|Offizielle Quelle wird abgefragt…
Herramientas propias en esta pagina. No se ha abierto otra web ni conectado la radio.|Native tools on this page. No other website opened or radio connected.|Outils natifs sur cette page. Aucun autre site ouvert ni radio connectée.|Eigene Werkzeuge auf dieser Seite. Keine andere Website geöffnet oder Gerät verbunden.
Si el navegador bloqueo la nueva pestana, utiliza este enlace:|If the browser blocked the new tab, use this link:|Si le navigateur a bloqué le nouvel onglet, utilisez ce lien :|Falls der Browser den neuen Tab blockiert hat, diesen Link nutzen:
Esta herramienta no puede ejecutarse dentro de un marco.|This tool cannot run inside a frame.|Cet outil ne peut pas s’exécuter dans un cadre.|Dieses Werkzeug kann nicht in einem Frame ausgeführt werden.
Abrir en una pestana nueva|Open in a new tab|Ouvrir dans un nouvel onglet|In neuem Tab öffnen
{0}: finalizado.|{0}: completed.|{0} : terminé.|{0}: abgeschlossen.
{0} El respaldo ya esta guardado. Esta accion modifica la radio. Escribe {1} para confirmar.|{0} The backup has already been saved. This action modifies the radio. Type {1} to confirm.|{0} La sauvegarde est déjà enregistrée. Cette action modifie la radio. Saisissez {1} pour confirmer.|{0} Sicherung bereits gespeichert. Diese Aktion verändert das Gerät. Zur Bestätigung {1} eingeben.
Enviar {0}, pulsacion larga? Puede modificar ajustes o activar la funcion asignada. No se garantiza solo recepcion.|Send {0}, long press? It may change settings or activate the assigned function. Receive-only operation is not guaranteed.|Envoyer {0}, appui long ? Peut modifier les réglages ou activer la fonction affectée. La réception seule n’est pas garantie.|{0} senden, langer Tastendruck? Kann Einstellungen ändern oder zugewiesene Funktion aktivieren. Reiner Empfang nicht garantiert.
Enviar {0}, pulsacion corta? Puede modificar ajustes o activar la funcion asignada. No se garantiza solo recepcion.|Send {0}, short press? It may change settings or activate the assigned function. Receive-only operation is not guaranteed.|Envoyer {0}, appui court ? Peut modifier les réglages ou activer la fonction affectée. La réception seule n’est pas garantie.|{0} senden, kurzer Tastendruck? Kann Einstellungen ändern oder zugewiesene Funktion aktivieren. Reiner Empfang nicht garantiert.
Se perdera el estado transitorio no guardado. No cambia de slot ni de banco CFG. Escribe REINICIAR RADIO.|Unsaved transient state will be lost. Does not change slot or CFG bank. Type REINICIAR RADIO.|L’état transitoire non enregistré sera perdu. Ne change ni slot ni banque CFG. Saisissez REINICIAR RADIO.|Ungespeicherter flüchtiger Zustand geht verloren. Kein Slot- oder CFG-Bankwechsel. REINICIAR RADIO eingeben.
Se instalara y verificara una copia en destino y despues se borrara el origen. No es una transaccion atomica. Escribe {0}.|A copy will be installed and verified at the destination, then the source erased. This is not an atomic transaction. Type {0}.|Une copie sera installée et vérifiée à destination, puis la source effacée. Ce n’est pas une transaction atomique. Saisissez {0}.|Kopie wird am Ziel installiert und geprüft, danach Quelle gelöscht. Keine atomare Transaktion. {0} eingeben.
Se borraran todas las apps Labs, sin modificar firmware, canales ni calibracion. No se puede deshacer sin respaldo. Escribe {0}.|All Labs apps will be erased, without modifying firmware, channels or calibration. Cannot be undone without a backup. Type {0}.|Toutes les applications Labs seront effacées, sans modifier firmware, canaux ni étalonnage. Impossible à annuler sans sauvegarde. Saisissez {0}.|Alle Labs-Apps werden gelöscht, ohne Firmware, Kanäle oder Kalibrierung zu ändern. Ohne Sicherung nicht rückgängig zu machen. {0} eingeben.
Quitar canal {0} del archivo local? La radio no se modifica.|Remove channel {0} from the local file? The radio is not modified.|Retirer le canal {0} du fichier local ? La radio n’est pas modifiée.|Kanal {0} aus lokaler Datei entfernen? Gerät bleibt unverändert.
Quitar canal {0} del archivo y sus referencias en zonas/listas? La radio no se modifica.|Remove channel {0} from the file and its zone/list references? The radio is not modified.|Retirer le canal {0} du fichier et ses références dans les zones/listes ? La radio n’est pas modifiée.|Kanal {0} und dessen Zonen-/Listenverweise aus Datei entfernen? Gerät bleibt unverändert.
Reemplazar los canales de la edicion local por esta copia? Los ajustes del banco leido se conservan. Todavia no se escribe en la radio.|Replace locally edited channels with this backup? Settings of the read bank are preserved. Nothing is written to the radio yet.|Remplacer les canaux de la modification locale par cette sauvegarde ? Les réglages de la banque lue sont conservés. Aucune écriture radio pour le moment.|Lokal bearbeitete Kanäle durch diese Sicherung ersetzen? Einstellungen der gelesenen Bank bleiben erhalten. Noch kein Schreiben ins Gerät.
Se reemplazara el logo externo; no cambia la calibracion ni canales. Escribe INSTALAR LOGO.|The external logo will be replaced; calibration and channels remain unchanged. Type INSTALAR LOGO.|Le logo externe sera remplacé ; étalonnage et canaux inchangés. Saisissez INSTALAR LOGO.|Externes Logo wird ersetzt; Kalibrierung und Kanäle bleiben unverändert. INSTALAR LOGO eingeben.
Sustituiras recursos del firmware activo si coincide Build ID {0}. Una interrupcion puede dejar pantalla sin recursos. Escribe {1}.|Active firmware resources will be replaced if Build ID {0} matches. An interruption may leave the display without resources. Type {1}.|Les ressources du firmware actif seront remplacées si Build ID {0} correspond. Une interruption peut laisser l’écran sans ressources. Saisissez {1}.|Ressourcen aktiver Firmware werden bei passender Build ID {0} ersetzt. Unterbrechung kann Anzeige ohne Ressourcen hinterlassen. {1} eingeben.
Se sustituyen los parametros RF especificos de tu unidad. Archivo SHA-256 {0}. Una calibracion ajena puede causar funcionamiento incorrecto. Escribe {1}.|Your unit-specific RF parameters will be replaced. File SHA-256 {0}. Another unit's calibration may cause incorrect operation. Type {1}.|Les paramètres RF propres à votre unité seront remplacés. Fichier SHA-256 {0}. Un étalonnage étranger peut provoquer un mauvais fonctionnement. Saisissez {1}.|Gerätespezifische RF-Parameter werden ersetzt. Datei-SHA-256 {0}. Fremde Kalibrierung kann Fehlfunktion verursachen. {1} eingeben.
Se reemplazaran canales de todos los bancos, slots, apps, ajustes y registro RF. Se conserva el sector de calibracion actual. No apagues ni desconectes. SHA-256 {0}. Escribe {1}.|Channels in all banks, slots, apps, settings and RF log will be replaced. The current calibration sector is preserved. Do not power off or disconnect. SHA-256 {0}. Type {1}.|Les canaux de toutes les banques, slots, applications, réglages et journal RF seront remplacés. Le secteur d’étalonnage actuel est conservé. N’éteignez pas et ne déconnectez pas. SHA-256 {0}. Saisissez {1}.|Kanäle aller Bänke, Slots, Apps, Einstellungen und RF-Protokoll werden ersetzt. Aktueller Kalibrierungssektor bleibt erhalten. Nicht ausschalten oder trennen. SHA-256 {0}. {1} eingeben.
Se borraran slots, todos los bancos de canales, apps y registros RF. Requiere completar DFU despues, sin cerrar esta pagina. Se conserva calibracion. Escribe {0}.|Slots, all channel banks, apps and RF logs will be erased. DFU must then be completed without closing this page. Calibration is preserved. Type {0}.|Slots, toutes les banques de canaux, applications et journaux RF seront effacés. DFU doit ensuite être terminé sans fermer cette page. L’étalonnage est conservé. Saisissez {0}.|Slots, alle Kanalbänke, Apps und RF-Protokolle werden gelöscht. DFU danach abschließen, ohne diese Seite zu schließen. Kalibrierung bleibt erhalten. {0} eingeben.
Radio apagada: manten PTT al encender, comprueba LED encendido y pantalla apagada, suelta PTT. Se graba firmware interno {0}, no el bootloader. Escribe {1}.|Radio off: hold PTT while powering on, check that the LED is on and the screen off, then release PTT. Writes internal firmware {0}, not the bootloader. Type {1}.|Radio éteinte : maintenez PTT à l’allumage, vérifiez LED allumée et écran éteint, puis relâchez PTT. Écriture du firmware interne {0}, pas du bootloader. Saisissez {1}.|Gerät aus: PTT beim Einschalten halten, LED an und Display aus prüfen, PTT loslassen. Interne Firmware {0} wird geschrieben, nicht Bootloader. {1} eingeben.
Sustituiras firmware interno por F4HWN {0}. No actualiza Main externo. Despues debes instalar recursos Build ID {1} del mismo paquete con respaldo nuevo. SHA-256 paquete {2}. Escribe {3}.|Internal firmware will be replaced with F4HWN {0}. External Main is not updated. Then install resources with Build ID {1} from the same package with a new backup. Package SHA-256 {2}. Type {3}.|Le firmware interne sera remplacé par F4HWN {0}. Main externe n’est pas mis à jour. Installez ensuite les ressources Build ID {1} du même paquet avec une nouvelle sauvegarde. SHA-256 du paquet {2}. Saisissez {3}.|Interne Firmware wird durch F4HWN {0} ersetzt. Externes Main wird nicht aktualisiert. Danach Ressourcen mit Build ID {1} aus demselben Paket mit neuer Sicherung installieren. Paket-SHA-256 {2}. {3} eingeben.
Sustituiras firmware interno por F4HWN {0}. No actualiza Main externo. SHA-256 paquete {1}. Escribe {2}.|Internal firmware will be replaced with F4HWN {0}. External Main is not updated. Package SHA-256 {1}. Type {2}.|Le firmware interne sera remplacé par F4HWN {0}. Main externe n’est pas mis à jour. SHA-256 du paquet {1}. Saisissez {2}.|Interne Firmware wird durch F4HWN {0} ersetzt. Externes Main wird nicht aktualisiert. Paket-SHA-256 {1}. {2} eingeben.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
AT-D878UV / UVII (confirmar variante)|AT-D878UV / UVII (confirm variant)|AT-D878UV / UVII (confirmer la variante)|AT-D878UV / UVII (Variante bestätigen)
AT-D578UV (confirmar variante)|AT-D578UV (confirm variant)|AT-D578UV (confirmer la variante)|AT-D578UV (Variante bestätigen)
Modelo y revision exactos de destino (seleccion manual)|Exact destination model and revision (manual selection)|Modèle et révision exacts de destination (sélection manuelle)|Genaues Zielmodell und Revision (manuelle Auswahl)
Primero consulta los modelos disponibles|Query available models first|Consultez d’abord les modèles disponibles|Zuerst verfügbare Modelle abfragen
Firmware / variante|Firmware / variant|Firmware / variante|Firmware / Variante
Sin catalogo|No catalog|Aucun catalogue|Kein Katalog
Se reemplazara el firmware externo del slot {0}. No apagues ni desconectes.|External firmware in slot {0} will be replaced. Do not power off or disconnect.|Le firmware externe du slot {0} sera remplacé. N’éteignez pas et ne déconnectez pas.|Externe Firmware in Slot {0} wird ersetzt. Nicht ausschalten oder trennen.
Se borrara el firmware del slot {0}, NO sus ajustes.|Firmware in slot {0} will be erased, NOT its settings.|Le firmware du slot {0} sera effacé, PAS ses réglages.|Firmware in Slot {0} wird gelöscht, NICHT dessen Einstellungen.
Se eliminaran canales y ajustes del banco CFG {0}. No es borrar firmware.|Channels and settings in CFG bank {0} will be deleted. This is not firmware erasure.|Les canaux et réglages de la banque CFG {0} seront supprimés. Ce n’est pas un effacement de firmware.|Kanäle und Einstellungen der CFG-Bank {0} werden gelöscht. Keine Firmwarelöschung.
Se instalara la app en el hueco {0}, reemplazando lo que haya. Se ejecutara con acceso total a la radio.|The app will be installed in position {0}, replacing existing content. It will run with full radio access.|L’application sera installée dans l’emplacement {0}, remplaçant son contenu. Elle s’exécutera avec accès total à la radio.|App wird auf Platz {0} installiert und ersetzt vorhandenen Inhalt. Sie läuft mit vollem Gerätezugriff.
Se borrara la app del hueco {0}. No afecta a canales ni firmware.|The app in position {0} will be erased. Channels and firmware are unaffected.|L’application de l’emplacement {0} sera effacée. Canaux et firmware inchangés.|App auf Platz {0} wird gelöscht. Kanäle und Firmware bleiben unverändert.
Se modificaran memorias del banco activo. No apagues la radio durante la escritura.|Memories in the active bank will be modified. Do not power off the radio while writing.|Les mémoires de la banque active seront modifiées. N’éteignez pas la radio pendant l’écriture.|Speicher der aktiven Bank werden geändert. Während Schreiben Gerät nicht ausschalten.
Se modificara el codeplug de la radio.|The radio's codeplug will be modified.|Le codeplug de la radio sera modifié.|Codeplug des Geräts wird geändert.
El respaldo ya esta guardado. Esta accion modifica la radio. Escribe {0} para confirmar.|The backup has already been saved. This action modifies the radio. Type {0} to confirm.|La sauvegarde est déjà enregistrée. Cette action modifie la radio. Saisissez {0} pour confirmer.|Sicherung bereits gespeichert. Diese Aktion verändert das Gerät. Zur Bestätigung {0} eingeben.
Conexion perdida: permiso de escritura revocado. Se requiere nuevo respaldo.|Connection lost: write permission revoked. A new backup is required.|Connexion perdue : autorisation d’écriture révoquée. Nouvelle sauvegarde requise.|Verbindung verloren: Schreibfreigabe widerrufen. Neue Sicherung erforderlich.
Nueva conexion: esperando registros de esta radio.|New connection: waiting for this radio's records.|Nouvelle connexion : en attente des enregistrements de cette radio.|Neue Verbindung: Warte auf Protokolle dieses Geräts.
Sesion solo lectura / CAT: sin respaldo ni permiso de escritura persistente.|Read-only / CAT session: no backup or persistent write permission.|Session lecture seule / CAT : sans sauvegarde ni autorisation d’écriture persistante.|Nur-Lese-/CAT-Sitzung: keine Sicherung oder dauerhafte Schreibfreigabe.
Escrituras bloqueadas: nueva sesion requiere nuevo respaldo.|Writing blocked: a new session requires a new backup.|Écriture bloquée : une nouvelle session exige une nouvelle sauvegarde.|Schreiben gesperrt: neue Sitzung erfordert neue Sicherung.
No navegues durante una operacion.|Do not navigate during an operation.|Ne naviguez pas pendant une opération.|Während eines Vorgangs nicht navigieren.
Desconecta la radio antes de cambiar de pagina.|Disconnect the radio before changing pages.|Déconnectez la radio avant de changer de page.|Gerät vor Seitenwechsel trennen.
Se requiere localhost o HTTPS para los conectores.|Connectors require localhost or HTTPS.|Les connecteurs nécessitent localhost ou HTTPS.|Verbindungen erfordern localhost oder HTTPS.
Examinando imagenes locales...|Examining local images…|Examen des images locales…|Lokale Abbilder werden geprüft…
{0} imagenes; {1} cumplen las comprobaciones de slots; {2} bloqueadas. No se ha escrito nada.|{0} images; {1} pass slot checks; {2} blocked. Nothing has been written.|{0} images ; {1} satisfont les contrôles de slots ; {2} bloquées. Aucune écriture effectuée.|{0} Abbilder; {1} bestehen Slot-Prüfungen; {2} gesperrt. Nichts geschrieben.
Biblioteca no disponible: {0}|Library unavailable: {0}|Bibliothèque indisponible : {0}|Bibliothek nicht verfügbar: {0}
Borrar del archivo|Delete from file|Supprimer du fichier|Aus Datei löschen
{0} canales en el archivo local; los cambios no se escriben automaticamente en la radio.|{0} channels in the local file; changes are not written to the radio automatically.|{0} canaux dans le fichier local ; les modifications ne sont pas écrites automatiquement sur la radio.|{0} Kanäle in lokaler Datei; Änderungen werden nicht automatisch ins Gerät geschrieben.
{0} presets leidos y validados; descarga solicitada. Comprueba que el archivo se ha guardado.|{0} presets read and validated; download requested. Check that the file was saved.|{0} préréglages lus et validés ; téléchargement demandé. Vérifiez que le fichier est enregistré.|{0} Voreinstellungen gelesen und geprüft; Download angefordert. Speicherung der Datei prüfen.
{0} presets importados y releidos en RAM. Sin EEPROM ni cambio de sintonia; 9 recupera un preset, 4 reanuda. Conserva el archivo para la proxima sesion.|{0} presets imported and read back in RAM. No EEPROM or tuning change; 9 recalls a preset, 4 resumes. Keep the file for the next session.|{0} préréglages importés et relus en RAM. Sans EEPROM ni changement d’accord ; 9 rappelle un préréglage, 4 reprend. Conservez le fichier pour la prochaine session.|{0} Voreinstellungen in RAM importiert und rückgelesen. Keine EEPROM- oder Abstimmungsänderung; 9 ruft Voreinstellung ab, 4 setzt fort. Datei für nächste Sitzung behalten.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
ERROR: {0}|ERROR: {0}|ERREUR : {0}|FEHLER: {0}
Canal no válido.|Invalid channel.|Canal invalide.|Ungültiger Kanal.
Falta el nombre del canal.|Channel name is missing.|Nom du canal manquant.|Kanalname fehlt.
Modo no admitido.|Unsupported mode.|Mode non pris en charge.|Nicht unterstützter Modus.
FM comercial 87.5-108 requiere capacidad confirmada en el perfil del modelo.|Broadcast FM 87.5–108 requires confirmed capability in the model profile.|La FM commerciale 87.5–108 nécessite une capacité confirmée dans le profil du modèle.|UKW-Rundfunk 87.5–108 erfordert bestätigte Fähigkeit im Modellprofil.
Frecuencia RF en MHz: hasta cinco decimales.|RF frequency in MHz: up to five decimal places.|Fréquence RF en MHz : cinq décimales maximum.|RF-Frequenz in MHz: bis zu fünf Nachkommastellen.
Banda no admitida o AM aerea sin confirmar.|Unsupported band or aviation AM not confirmed.|Bande non prise en charge ou AM aéronautique non confirmée.|Nicht unterstütztes Band oder Flugfunk-AM unbestätigt.
Color Code fuera de 0-15.|Color Code outside 0–15.|Color Code hors de 0–15.|Color Code außerhalb 0–15.
Time Slot fuera de 1-2.|Time Slot outside 1–2.|Time Slot hors de 1–2.|Time Slot außerhalb 1–2.
TG fuera de rango.|TG out of range.|TG hors plage.|TG außerhalb des Bereichs.
Indica la procedencia del canal.|Specify the channel's source.|Indiquez la provenance du canal.|Kanalherkunft angeben.
Se requieren listas de canales.|Channel lists required.|Listes de canaux requises.|Kanallisten erforderlich.
Limite del proyecto Beta: 4000 canales; verifica el limite de tu modelo.|Beta project limit: 4000 channels; check your model's limit.|Limite du projet Bêta : 4000 canaux ; vérifiez la limite de votre modèle.|Beta-Projektgrenze: 4000 Kanäle; Modellgrenze prüfen.
AM requiere y FM comercial requieren capacidades confirmadas manualmente.|AM and broadcast FM require manually confirmed capabilities.|AM et FM commerciale nécessitent des capacités confirmées manuellement.|AM und UKW-Rundfunk erfordern manuell bestätigte Fähigkeiten.
Registro RadioID: se requiere rptrs.|RadioID record: rptrs required.|Enregistrement RadioID : rptrs requis.|RadioID-Eintrag: rptrs erforderlich.
Desplazamiento ausente o invalido.|Missing or invalid offset.|Décalage absent ou invalide.|Ablage fehlt oder ist ungültig.
No hay TS publicado o hay demasiados grupos.|No published TS or too many groups.|Aucun TS publié ou trop de groupes.|Kein veröffentlichter TS oder zu viele Gruppen.
Asignacion TS/TG publicada invalida.|Invalid published TS/TG assignment.|Affectation TS/TG publiée invalide.|Veröffentlichte TS-/TG-Zuordnung ungültig.
Listado URE de repetidores no reconocido.|URE repeater list not recognized.|Liste de répéteurs URE non reconnue.|URE-Relaisliste nicht erkannt.
Frecuencia o desplazamiento sin unidades reconocidas.|Frequency or offset without recognized units.|Fréquence ou décalage sans unités reconnues.|Frequenz oder Ablage ohne erkannte Einheiten.
La lista local debe contener de 1 a 4000 registros en results.|Local list must contain 1 to 4000 records in results.|La liste locale doit contenir 1 à 4000 enregistrements dans results.|Lokale Liste muss 1 bis 4000 Einträge in results enthalten.
Se requiere una ubicacion valida.|A valid location is required.|Une position valide est requise.|Gültiger Standort erforderlich.
Radio de busqueda: 1-500 km.|Search radius: 1–500 km.|Rayon de recherche : 1–500 km.|Suchradius: 1–500 km.
Selecciona un archivo de hasta 8 MiB.|Select a file up to 8 MiB.|Sélectionnez un fichier de 8 MiB maximum.|Datei bis 8 MiB auswählen.
Apertura cancelada|Opening canceled|Ouverture annulée|Öffnen abgebrochen
Solo binario OpenGD77 estandar o configuracion F4HWN v6 reconocida; RDT no admitido.|Only standard OpenGD77 binary or recognized F4HWN v6 configuration; RDT not supported.|Binaire OpenGD77 standard ou configuration F4HWN v6 reconnue uniquement ; RDT non pris en charge.|Nur Standard-OpenGD77-Binärdatei oder erkannte F4HWN-v6-Konfiguration; RDT nicht unterstützt.
No hay repetidores FM validos en el listado URE|No valid FM repeaters in URE list|Aucun répéteur FM valide dans la liste URE|Keine gültigen FM-Relais in URE-Liste
No hay registros espanoles DMR validos en RadioID|No valid Spanish DMR records in RadioID|Aucun enregistrement DMR espagnol valide dans RadioID|Keine gültigen spanischen DMR-Einträge in RadioID
No hay repetidores FM/DMR operativos identificados como Espana|No operational FM/DMR repeaters identified as Spain|Aucun répéteur FM/DMR opérationnel identifié en Espagne|Keine betriebsbereiten FM-/DMR-Relais als Spanien identifiziert
Confirma AM aerea para tu modelo|Confirm aviation AM for your model|Confirmez l’AM aéronautique pour votre modèle|Flugfunk-AM für das Modell bestätigen
Se requiere results con 1-4000 servicios aereos|results with 1–4000 aviation services required|results avec 1–4000 services aéronautiques requis|results mit 1–4000 Flugfunkdiensten erforderlich
No hay servicios AIP dentro del radio elegido con coordenadas validas.|No AIP services with valid coordinates within the selected radius.|Aucun service AIP avec coordonnées valides dans le rayon choisi.|Keine AIP-Dienste mit gültigen Koordinaten im gewählten Umkreis.
Geolocalizacion no disponible.|Geolocation unavailable.|Géolocalisation indisponible.|Standortermittlung nicht verfügbar.
Confirma recepcion FM comercial para tu modelo.|Confirm broadcast FM reception for your model.|Confirmez la réception FM commerciale pour votre modèle.|UKW-Rundfunkempfang für das Modell bestätigen.
Pulsa primero Usar ubicacion del navegador.|Click Use browser location first.|Cliquez d’abord sur Utiliser la position du navigateur.|Zuerst Browserstandort verwenden anklicken.
No hay emisoras validas en el radio elegido.|No valid stations within the selected radius.|Aucune station valide dans le rayon choisi.|Keine gültigen Sender im gewählten Umkreis.
Error al guardar y cerrar el archivo local.|Error saving and closing local file.|Erreur d’enregistrement et de fermeture du fichier local.|Fehler beim Speichern und Schließen der lokalen Datei.
Completa el DFU pendiente; no ejecutes otras operaciones entre la preparacion y la programacion.|Complete pending DFU; do not perform other operations between preparation and programming.|Terminez le DFU en attente ; aucune autre opération entre préparation et programmation.|Ausstehendes DFU abschließen; keine anderen Vorgänge zwischen Vorbereitung und Programmierung.
Deten primero el seguimiento CAT con Detener seguimiento CAT.|Stop CAT tracking first using Stop CAT tracking.|Arrêtez d’abord le suivi CAT avec Arrêter le suivi CAT.|Zuerst CAT-Nachführung mit CAT-Nachführung stoppen beenden.
Error de operacion y de liberacion del puerto. Pulsa Desconectar antes de reintentar.|Operation and port release error. Click Disconnect before retrying.|Erreur d’opération et de libération du port. Cliquez sur Déconnecter avant de réessayer.|Vorgangs- und Portfreigabefehler. Vor erneutem Versuch Trennen anklicken.
Tampoco incluye el libro de contactos de los operadores: cada uno lo exporta en ADIF desde su consola.|It does not include the operators' contact logs either: each operator exports their own as ADIF from the console.|Elle n’inclut pas non plus le carnet de contacts des opérateurs : chacun exporte le sien en ADIF depuis sa console.|Auch die Kontaktbücher der Operatoren sind nicht enthalten: Jeder exportiert sein eigenes als ADIF aus der Konsole.
Para cambiarlo, sal y entra con el PIN.|To change it, sign out and sign in with the PIN.|Pour le modifier, déconnectez-vous et entrez avec le code PIN.|Zum Ändern abmelden und mit der PIN anmelden.
La copia ya no existe.|The backup no longer exists.|La sauvegarde n’existe plus.|Sicherung nicht mehr vorhanden.
Archivo ausente o corrupto.|File missing or corrupt.|Fichier absent ou corrompu.|Datei fehlt oder ist beschädigt.
Reinicio cancelado.|Restart canceled.|Redémarrage annulé.|Neustart abgebrochen.
Reinicio solicitado una sola vez; sin confirmacion de arranque.|Restart requested once; boot not confirmed.|Redémarrage demandé une seule fois ; démarrage non confirmé.|Neustart einmal angefordert; Start nicht bestätigt.
No se pudo crear la captura LCD.|Could not create LCD screenshot.|Impossible de créer la capture LCD.|LCD-Aufnahme konnte nicht erstellt werden.
CAT v1 disponible pero deshabilitado. Entra en SAT RX y pulsa 8 en la radio.|CAT v1 available but disabled. Enter SAT RX and press 8 on the radio.|CAT v1 disponible mais désactivé. Entrez en SAT RX et appuyez sur 8 sur la radio.|CAT v1 verfügbar, aber deaktiviert. SAT RX öffnen und am Gerät 8 drücken.
Introduce MHz con hasta cinco decimales.|Enter MHz with up to five decimal places.|Saisissez des MHz avec cinq décimales maximum.|MHz mit bis zu fünf Nachkommastellen eingeben.
Selecciona un archivo BHSP de exactamente 208 bytes.|Select a BHSP file of exactly 208 bytes.|Sélectionnez un fichier BHSP d’exactement 208 octets.|BHSP-Datei mit genau 208 Bytes auswählen.
Vacio / magic invalido|Empty / invalid magic|Vide / signature invalide|Leer / ungültige Kennung
Formato desconocido|Unknown format|Format inconnu|Unbekanntes Format
Selecciona una imagen de 256 bytes a 118 KiB.|Select an image from 256 bytes to 118 KiB.|Sélectionnez une image de 256 octets à 118 KiB.|Abbild von 256 Bytes bis 118 KiB auswählen.
Selecciona una imagen de 256 bytes a 118 KiB o un paquete v7/v8 completo.|Select an image from 256 bytes to 118 KiB or a complete v7/v8 package.|Sélectionnez une image de 256 octets à 118 KiB ou un paquet v7/v8 complet.|Abbild von 256 Bytes bis 118 KiB oder ein vollständiges v7/v8-Paket auswählen.
Paquete v7/v8 no verificable: el Build ID de la imagen no coincide con los recursos FWA1.|Unverifiable v7/v8 package: the image Build ID does not match the FWA1 resources.|Paquet v7/v8 non vérifiable : le Build ID de l’image ne correspond pas aux ressources FWA1.|Nicht prüfbares v7/v8-Paket: Die Build-ID des Abbilds passt nicht zu den FWA1-Ressourcen.
Paquete v7/v8 no verificable: falta trailer FWAT, FWA1 o el Build ID de la imagen no coincide.|Unverifiable v7/v8 package: FWAT trailer or FWA1 is missing, or the image Build ID does not match.|Paquet v7/v8 non vérifiable : trailer FWAT ou FWA1 absent, ou Build ID de l’image différent.|Nicht prüfbares v7/v8-Paket: FWAT-Trailer oder FWA1 fehlt bzw. die Build-ID des Abbilds passt nicht.
Paquete v7/v8 en slot: requiere respaldo completo verificado de esta sesion.|v7/v8 package in a slot: requires a verified full backup from this session.|Paquet v7/v8 dans un slot : sauvegarde complète vérifiée de cette session requise.|v7/v8-Paket in einem Slot: Verifizierte vollständige Sicherung dieser Sitzung erforderlich.
Los recursos de otro slot requieren firmware v7 o v8 activo en la radio.|Resources for another slot require v7/v8 firmware running on the radio.|Les ressources d’un autre slot exigent un firmware v7/v8 actif sur la radio.|Ressourcen eines anderen Slots erfordern aktive v7/v8-Firmware im Funkgerät.
El slot esta en ejecucion; arranca otro slot antes de reemplazarlo.|The slot is running; boot another slot before replacing it.|Le slot est en cours d’exécution ; démarrez un autre slot avant de le remplacer.|Der Slot läuft; starte einen anderen Slot, bevor du ihn ersetzt.
Los recursos del slot no aparecen validos tras verificar. No arranques el slot sin comprobarlo.|The slot resources do not appear valid after verification. Do not boot the slot without checking it.|Les ressources du slot ne semblent pas valides après vérification. Ne démarrez pas le slot sans vérification.|Die Slot-Ressourcen erscheinen nach der Prüfung nicht gültig. Slot nicht ohne Kontrolle starten.
Selecciona una carpeta con entre 1 y 256 archivos .bin.|Select a folder with 1 to 256 .bin files.|Sélectionnez un dossier avec 1 à 256 fichiers .bin.|Ordner mit 1 bis 256 .bin-Dateien auswählen.
Tamano fuera de los limites para slots.|Size outside slot limits.|Taille hors limites des slots.|Größe außerhalb der Slot-Grenzen.
Selecciona una imagen.|Select an image.|Sélectionnez une image.|Abbild auswählen.
Selecciona una imagen local admitida.|Select a supported local image.|Sélectionnez une image locale prise en charge.|Unterstütztes lokales Abbild auswählen.
Instalacion cancelada.|Installation canceled.|Installation annulée.|Installation abgebrochen.
Borrado cancelado.|Erasure canceled.|Effacement annulé.|Löschen abgebrochen.
Restablecimiento cancelado.|Reset canceled.|Réinitialisation annulée.|Zurücksetzen abgebrochen.
Movimiento cancelado.|Move canceled.|Déplacement annulé.|Verschieben abgebrochen.
Borrado global cancelado.|Global erasure canceled.|Effacement global annulé.|Gesamtlöschung abgebrochen.
Carga primero un archivo .app valido.|Load a valid .app file first.|Chargez d’abord un fichier .app valide.|Zuerst gültige .app-Datei laden.
Abre o lee primero una configuracion Quansheng.|Open or read a Quansheng configuration first.|Ouvrez ou lisez d’abord une configuration Quansheng.|Zuerst Quansheng-Konfiguration öffnen oder lesen.
Lee o abre primero una configuracion Quansheng.|Read or open a Quansheng configuration first.|Lisez ou ouvrez d’abord une configuration Quansheng.|Zuerst Quansheng-Konfiguration lesen oder öffnen.
Descarga de configuracion solicitada. Comprueba Descargas; este navegador no confirma que se haya guardado.|Configuration download requested. Check Downloads; this browser does not confirm saving.|Téléchargement de configuration demandé. Vérifiez Téléchargements ; ce navigateur ne confirme pas l’enregistrement.|Konfigurationsdownload angefordert. Downloads prüfen; Browser bestätigt Speicherung nicht.
Archivo escrito y cerrado.|File written and closed.|Fichier écrit et fermé.|Datei geschrieben und geschlossen.
Descarga solicitada; comprueba Descargas.|Download requested; check Downloads.|Téléchargement demandé ; vérifiez Téléchargements.|Download angefordert; Downloads prüfen.
Restore requiere un binario de configuracion de 41344 bytes.|Restore requires a 41344-byte configuration binary.|Restore nécessite un binaire de configuration de 41344 octets.|Restore erfordert Konfigurationsbinärdatei mit 41344 Bytes.
Conecta y lee primero el banco activo de destino.|Connect and read the destination active bank first.|Connectez-vous et lisez d’abord la banque active cible.|Zuerst verbinden und aktive Zielbank lesen.
Restore local cancelado.|Local restore canceled.|Restauration locale annulée.|Lokale Wiederherstellung abgebrochen.
Restore preparado solo en memoria. Revisa canales y usa Escribir y releer canales con respaldo completo y confirmacion.|Restore staged in memory only. Review channels and use Write and read back channels with a full backup and confirmation.|Restauration préparée uniquement en mémoire. Vérifiez les canaux et utilisez Écrire et relire les canaux avec sauvegarde complète et confirmation.|Wiederherstellung nur im Speicher vorbereitet. Kanäle prüfen und Kanäle schreiben und erneut lesen mit vollständiger Sicherung und Bestätigung nutzen.
Lee primero la configuracion de esta radio.|Read this radio's configuration first.|Lisez d’abord la configuration de cette radio.|Zuerst Konfiguration dieses Geräts lesen.
Canales releidos byte a byte. Reinicia la radio manualmente para recargar sus caches.|Channels read back byte by byte. Restart the radio manually to reload its caches.|Canaux relus octet par octet. Redémarrez manuellement la radio pour recharger ses caches.|Kanäle Byte für Byte rückgelesen. Gerät manuell neu starten, um Caches neu zu laden.
La configuracion debe tener exactamente 41344 bytes.|Configuration must be exactly 41344 bytes.|La configuration doit faire exactement 41344 octets.|Konfiguration muss genau 41344 Bytes groß sein.
Selecciona primero un canal Quansheng.|Select a Quansheng channel first.|Sélectionnez d’abord un canal Quansheng.|Zuerst Quansheng-Kanal auswählen.
El archivo debe tener exactamente 131072 bytes.|File must be exactly 131072 bytes.|Le fichier doit faire exactement 131072 octets.|Datei muss genau 131072 Bytes groß sein.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Exportar copia|Export backup|Exporter la sauvegarde|Sicherung exportieren
Exportar archivo|Export file|Exporter le fichier|Datei exportieren
Solicitar reinicio|Request restart|Demander un redémarrage|Neustart anfordern
Consultar estadisticas ARDF|Query ARDF statistics|Consulter les statistiques ARDF|ARDF-Statistik abfragen
Cargar firmware local|Load local firmware|Charger le firmware local|Lokale Firmware laden
Examinar biblioteca Multiboot local|Scan local Multiboot library|Examiner la bibliothèque Multiboot locale|Lokale Multiboot-Bibliothek prüfen
Preparar imagen de la biblioteca|Prepare library image|Préparer l’image de la bibliothèque|Bibliotheksabbild vorbereiten
Instalar firmware|Install firmware|Installer le firmware|Firmware installieren
Restablecer banco|Reset bank|Réinitialiser la banque|Bank zurücksetzen
Exportar app|Export app|Exporter l’application|App exportieren
Mover app|Move app|Déplacer l’application|App verschieben
Cargar app local|Load local app|Charger l’application locale|Lokale App laden
Instalar app|Install app|Installer l’application|App installieren
Borrar app|Erase app|Effacer l’application|App löschen
Borrar canal local Quansheng|Delete local Quansheng channel|Supprimer le canal local Quansheng|Lokalen Quansheng-Kanal löschen
Asignar lista de escaneo Quansheng|Assign Quansheng scan list|Affecter la liste de balayage Quansheng|Quansheng-Scanliste zuordnen
Leer configuracion Quansheng|Read Quansheng configuration|Lire la configuration Quansheng|Quansheng-Konfiguration lesen
Guardar configuracion Quansheng|Save Quansheng configuration|Enregistrer la configuration Quansheng|Quansheng-Konfiguration speichern
Backup de canales del banco activo|Back up active bank channels|Sauvegarder les canaux de la banque active|Kanäle der aktiven Bank sichern
Preparar Restore de canales|Prepare channel restore|Préparer la restauration des canaux|Kanalwiederherstellung vorbereiten
Escribir canales Quansheng Beta|Write Quansheng channels Beta|Écrire les canaux Quansheng Bêta|Quansheng-Kanäle schreiben Beta
Abrir configuracion Quansheng|Open Quansheng configuration|Ouvrir la configuration Quansheng|Quansheng-Konfiguration öffnen
Actualizar canal Quansheng local|Update local Quansheng channel|Actualiser le canal local Quansheng|Lokalen Quansheng-Kanal aktualisieren
Borrar canal local OpenGD77|Delete local OpenGD77 channel|Supprimer le canal local OpenGD77|Lokalen OpenGD77-Kanal löschen
Guardar codeplug|Save codeplug|Enregistrer le codeplug|Codeplug speichern
Abrir codeplug|Open codeplug|Ouvrir le codeplug|Codeplug öffnen
Editar canal local|Edit local channel|Modifier le canal local|Lokalen Kanal bearbeiten
Conectar y crear respaldo automatico|Connect and create automatic backup|Connecter et créer une sauvegarde automatique|Verbinden und automatische Sicherung erstellen
Conectar Quansheng solo lectura / CAT|Connect Quansheng read-only / CAT|Connecter Quansheng en lecture seule / CAT|Quansheng nur lesend / CAT verbinden
Consultar historial local|Query local history|Consulter l’historique local|Lokalen Verlauf abfragen
Comprobar acceso RepeaterBook|Check RepeaterBook access|Vérifier l’accès RepeaterBook|RepeaterBook-Zugriff prüfen
Preparar repetidores Bricohams Murcia|Prepare Bricohams Murcia repeaters|Préparer les répéteurs Bricohams de Murcie|Bricohams-Murcia-Relais vorbereiten
Descargar plantilla aeronautica|Download aviation template|Télécharger le modèle aéronautique|Flugfunkvorlage herunterladen
Descargar plantilla FM Murcia|Download Murcia FM template|Télécharger le modèle FM Murcie|FM-Murcia-Vorlage herunterladen
Descargar repetidores Bricohams Murcia|Download Bricohams Murcia repeaters|Télécharger les répéteurs Bricohams de Murcie|Bricohams-Murcia-Relais herunterladen
Configurar RepeaterBook local|Configure local RepeaterBook|Configurer RepeaterBook local|Lokales RepeaterBook konfigurieren
Consultar RepeaterBook|Query RepeaterBook|Consulter RepeaterBook|RepeaterBook abfragen
Importar fichero local de repetidores|Import local repeater file|Importer un fichier local de répéteurs|Lokale Relaisdatei importieren
Seleccionar repetidores visibles|Select visible repeaters|Sélectionner les répéteurs visibles|Sichtbare Relais auswählen
Banda|Band|Bande|Band
Frecuencia MHz|Frequency MHz|Fréquence MHz|Frequenz MHz
Preparar repetidores seleccionados|Stage selected repeaters|Préparer les répéteurs sélectionnés|Ausgewählte Relais vorbereiten
Pagina anterior RadioID|Previous RadioID page|Page RadioID précédente|Vorherige RadioID-Seite
Pagina siguiente RadioID|Next RadioID page|Page RadioID suivante|Nächste RadioID-Seite
Seleccionar contactos visibles|Select visible contacts|Sélectionner les contacts visibles|Sichtbare Kontakte auswählen
Vaciar seleccion|Clear selection|Vider la sélection|Auswahl leeren
Anadir contactos al codeplug local|Add contacts to local codeplug|Ajouter les contacts au codeplug local|Kontakte zum lokalen Codeplug hinzufügen
Guardar seleccion RadioID|Save RadioID selection|Enregistrer la sélection RadioID|RadioID-Auswahl speichern
Preparar PMR446 solo RX|Stage PMR446 RX only|Préparer PMR446 RX uniquement|PMR446 nur RX vorbereiten
Importar CSV local de canales|Import local channel CSV|Importer un CSV local de canaux|Lokales Kanal-CSV importieren
Anadir canales al codeplug local|Add channels to local codeplug|Ajouter les canaux au codeplug local|Kanäle zum lokalen Codeplug hinzufügen
Cargar SAT Doppler en archivo Quansheng|Load SAT Doppler into Quansheng file|Charger SAT Doppler dans le fichier Quansheng|SAT-Doppler in Quansheng-Datei laden
Exportar canales FM|Export FM channels|Exporter les canaux FM|FM-Kanäle exportieren
Guardar proyecto local|Save local project|Enregistrer le projet local|Lokales Projekt speichern
Actualizar TLE oficial|Update official TLE|Actualiser les TLE officiels|Offizielle TLE aktualisieren
Actualizar TLE del satelite elegido|Update selected satellite TLE|Actualiser les TLE du satellite choisi|TLE des gewählten Satelliten aktualisieren
Consultar frecuencias de satelite|Query satellite frequencies|Consulter les fréquences du satellite|Satellitenfrequenzen abfragen
Preparar canal satelital|Stage satellite channel|Préparer le canal satellite|Satellitenkanal vorbereiten
Cargar satelite en codeplug local|Load satellite into local codeplug|Charger le satellite dans le codeplug local|Satellit in lokalen Codeplug laden
Leer lista SAT del codeplug|Read codeplug SAT list|Lire la liste SAT du codeplug|SAT-Liste des Codeplugs lesen
Obtener posicion con consentimiento|Get location with consent|Obtenir la position avec consentement|Standort mit Zustimmung ermitteln
Calcular pases localmente|Calculate passes locally|Calculer les passages localement|Überflüge lokal berechnen
Reabrir plan de pases|Reopen pass plan|Rouvrir le plan de passages|Überflugplan erneut öffnen
Preparar canales Doppler|Stage Doppler channels|Préparer les canaux Doppler|Doppler-Kanäle vorbereiten
Guardar prediccion de pases|Save pass prediction|Enregistrer la prévision de passages|Überflugvorhersage speichern
Guardar elementos orbitales|Save orbital elements|Enregistrer les éléments orbitaux|Bahnelemente speichern
Cargar user.csv de RadioID|Load RadioID user.csv|Charger user.csv de RadioID|RadioID-user.csv laden
Consultar catalogo oficial|Query official catalog|Consulter le catalogue officiel|Offiziellen Katalog abfragen
Descargar firmware oficial|Download official firmware|Télécharger le firmware officiel|Offizielle Firmware herunterladen
Verificar archivo cargado|Verify loaded file|Vérifier le fichier chargé|Geladene Datei prüfen
Guardar manifiesto de procedencia|Save provenance manifest|Enregistrer le manifeste de provenance|Herkunftsmanifest speichern
Preparar imagen oficial para slot|Prepare official image for slot|Préparer l’image officielle pour un slot|Offizielles Abbild für Slot vorbereiten
Copiar comando Bricohams|Copy Bricohams command|Copier la commande Bricohams|Bricohams-Befehl kopieren
Comprobar compilacion|Verify build|Vérifier la compilation|Build prüfen
Preparar firmware a medida|Prepare custom firmware|Préparer le firmware personnalisé|Angepasste Firmware vorbereiten
Comprobar recursos|Check resources|Vérifier les ressources|Ressourcen prüfen
F4HWN v8 guarda las apps en otro formato y no acepta las de v6/v7. Instala las apps de v8 con UV Studio.|F4HWN v8 stores apps in another format and does not accept v6/v7 apps. Install v8 apps with UV Studio.|F4HWN v8 enregistre les applications dans un autre format et refuse celles de v6/v7. Installez les applications v8 avec UV Studio.|F4HWN v8 speichert Apps in einem anderen Format und akzeptiert keine v6/v7-Apps. v8-Apps mit UV Studio installieren.
Instalar recursos v7/v8|Install v7/v8 resources|Installer les ressources v7/v8|v7/v8-Ressourcen installieren
Backup calibracion|Back up calibration|Sauvegarder l’étalonnage|Kalibrierung sichern
Restore calibracion|Restore calibration|Restaurer l’étalonnage|Kalibrierung wiederherstellen
Comprobar calibracion|Check calibration|Vérifier l’étalonnage|Kalibrierung prüfen
Preparar logo|Prepare logo|Préparer le logo|Logo vorbereiten
Leer logo de arranque|Read boot logo|Lire le logo de démarrage|Startlogo lesen
Instalar logo de arranque|Install boot logo|Installer le logo de démarrage|Startlogo installieren
Backup Flash externa|Back up external Flash|Sauvegarder la Flash externe|Externen Flash sichern
Comprobar Flash externa|Check external Flash|Vérifier la Flash externe|Externen Flash prüfen
Restore Flash externa|Restore external Flash|Restaurer la Flash externe|Externen Flash wiederherstellen
Preparar firmware principal|Prepare main firmware|Préparer le firmware principal|Hauptfirmware vorbereiten
Verificar stock|Verify stock files|Vérifier les fichiers d’usine|Werksdateien prüfen
Restaurar Flash stock|Restore stock Flash|Restaurer la Flash d’usine|Werks-Flash wiederherstellen
DFU firmware|DFU firmware|Firmware DFU|DFU-Firmware
Este firmware no admite la copia de Flash externa (0x0738). La copia de EEPROM y calibracion sigue disponible. Instala una compilacion Bricohams con 0x0738 para habilitarla.|This firmware does not support external Flash backup (0x0738). EEPROM and calibration backup is still available. Install a Bricohams build with 0x0738 to enable it.|Ce firmware ne prend pas en charge la sauvegarde de la Flash externe (0x0738). La sauvegarde EEPROM et étalonnage reste disponible. Installez une version Bricohams avec 0x0738 pour l’activer.|Diese Firmware unterstützt keine Sicherung des externen Flash (0x0738). Die EEPROM- und Kalibrierungssicherung bleibt verfügbar. Installieren Sie einen Bricohams-Build mit 0x0738, um sie zu aktivieren.
Solo lectura: este firmware no admite la copia de Flash externa (0x0738). Calibracion y configuracion guardadas; escritura bloqueada. Instala una compilacion Bricohams con 0x0738 para habilitarla.|Read-only: this firmware does not support external Flash backup (0x0738). Calibration and configuration saved; writing blocked. Install a Bricohams build with 0x0738 to enable it.|Lecture seule : ce firmware ne prend pas en charge la sauvegarde de la Flash externe (0x0738). Étalonnage et configuration enregistrés ; écriture bloquée. Installez une version Bricohams avec 0x0738 pour l’activer.|Nur Lesen: Diese Firmware unterstützt keine Sicherung des externen Flash (0x0738). Kalibrierung und Konfiguration gespeichert; Schreiben gesperrt. Installieren Sie einen Bricohams-Build mit 0x0738, um es zu aktivieren.
Lectura de Flash interrumpida en {0} tras {1} reintentos (USB inestable). Reintenta la copia; la radio sigue conectada.|Flash read interrupted at {0} after {1} retries (unstable USB). Retry the backup; the radio is still connected.|Lecture de la Flash interrompue à {0} après {1} nouvelles tentatives (USB instable). Relancez la sauvegarde ; la radio reste connectée.|Flash-Lesen bei {0} nach {1} Wiederholungen unterbrochen (instabiles USB). Sicherung erneut versuchen; das Funkgerät bleibt verbunden.
Respuesta de Flash perdida: leyendo en bloques de {0} bytes.|Flash reply lost: reading in blocks of {0} bytes.|Réponse Flash perdue : lecture par blocs de {0} octets.|Flash-Antwort verloren: Lesen in Blöcken zu {0} Bytes.
DFU: reintentando la misma pagina {0} ({1}/{2}).|DFU: retrying the same page {0} ({1}/{2}).|DFU : nouvelle tentative de la même page {0} ({1}/{2}).|DFU: gleiche Seite {0} wird erneut gesendet ({1}/{2}).
DFU: avisos del bootloader {0}/{1}.|DFU: bootloader notices {0}/{1}.|DFU : avis du bootloader {0}/{1}.|DFU: Bootloader-Meldungen {0}/{1}.
Reintentar copia|Retry backup|Réessayer la sauvegarde|Sicherung wiederholen
Escrituras bloqueadas: copia incompleta. Pulsa Reintentar copia; la radio sigue conectada.|Writes locked: incomplete backup. Press Retry backup; the radio is still connected.|Écritures verrouillées : sauvegarde incomplète. Appuyez sur Réessayer la sauvegarde ; la radio reste connectée.|Schreiben gesperrt: Sicherung unvollständig. Drücken Sie Sicherung wiederholen; das Funkgerät bleibt verbunden.
Límite de GitHub alcanzado; se usa la copia guardada ({0}) — se podrá actualizar a las {1}.|GitHub limit reached; using the saved copy ({0}) — it can be refreshed at {1}.|Limite GitHub atteinte ; la copie enregistrée ({0}) est utilisée — mise à jour possible à {1}.|GitHub-Limit erreicht; die gespeicherte Kopie ({0}) wird verwendet — Aktualisierung ab {1} möglich.
Límite de GitHub alcanzado; se usa la copia guardada ({0}).|GitHub limit reached; using the saved copy ({0}).|Limite GitHub atteinte ; la copie enregistrée ({0}) est utilisée.|GitHub-Limit erreicht; die gespeicherte Kopie ({0}) wird verwendet.
Límite de GitHub alcanzado; se usa el catálogo incluido en el sitio ({0}) — se podrá actualizar a las {1}.|GitHub limit reached; using the catalog bundled with the site ({0}) — it can be refreshed at {1}.|Limite GitHub atteinte ; le catalogue fourni avec le site ({0}) est utilisé — mise à jour possible à {1}.|GitHub-Limit erreicht; der mit der Website gelieferte Katalog ({0}) wird verwendet — Aktualisierung ab {1} möglich.
Límite de GitHub alcanzado; se usa el catálogo incluido en el sitio ({0}).|GitHub limit reached; using the catalog bundled with the site ({0}).|Limite GitHub atteinte ; le catalogue fourni avec le site ({0}) est utilisé.|GitHub-Limit erreicht; der mit der Website gelieferte Katalog ({0}) wird verwendet.
No se pudo contactar con GitHub; se usa la copia guardada ({0}).|Could not reach GitHub; using the saved copy ({0}).|Impossible de joindre GitHub ; la copie enregistrée ({0}) est utilisée.|GitHub nicht erreichbar; die gespeicherte Kopie ({0}) wird verwendet.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
{0} canales anadidos al proyecto local; no se ha escrito en la radio.|{0} channels added to the local project; nothing written to the radio.|{0} canaux ajoutés au projet local ; aucune écriture radio.|{0} Kanäle zum lokalen Projekt hinzugefügt; nichts ins Gerät geschrieben.
{0} repetidores compatibles preparados para seleccionar; {1} excluidos. Consulta el resumen.|{0} compatible repeaters ready for selection; {1} excluded. Check the summary.|{0} répéteurs compatibles prêts à sélectionner ; {1} exclus. Consultez le résumé.|{0} kompatible Relais zur Auswahl vorbereitet; {1} ausgeschlossen. Übersicht prüfen.
Descarga de plantilla AM solicitada; no importada como FM ni escrita en la radio.|AM template download requested; not imported as FM or written to the radio.|Téléchargement du modèle AM demandé ; ni importé en FM ni écrit sur la radio.|AM-Vorlagendownload angefordert; nicht als FM importiert oder ins Gerät geschrieben.
Descarga de plantilla de radiodifusion solicitada. Sin escritura en la radio; usar receptor FM comercial.|Broadcast template download requested. No writing to the radio; use a broadcast FM receiver.|Téléchargement du modèle de radiodiffusion demandé. Aucune écriture radio ; utiliser un récepteur FM commerciale.|Rundfunkvorlagendownload angefordert. Kein Schreiben ins Gerät; UKW-Rundfunkempfänger nutzen.
Descarga CSV solicitada; comprueba Descargas. Preset no verificado en RF, no escrito en la radio.|CSV download requested; check Downloads. Preset not RF-verified or written to the radio.|Téléchargement CSV demandé ; vérifiez Téléchargements. Préréglage non vérifié en RF, non écrit sur la radio.|CSV-Download angefordert; Downloads prüfen. Voreinstellung nicht RF-geprüft oder ins Gerät geschrieben.
{0} contactos privados importados; {1} duplicados. Archivo local; sin escribir radio.|{0} private contacts imported; {1} duplicates. Local file; nothing written to radio.|{0} contacts privés importés ; {1} doublons. Fichier local ; aucune écriture radio.|{0} private Kontakte importiert; {1} Duplikate. Lokale Datei; kein Schreiben ins Gerät.
{0} grupos BrandMeister importados; {1} duplicados. Se guardan como TG numerico; asigna los grupos a tus canales en el CPS.|{0} BrandMeister groups imported; {1} duplicates. Saved as numeric TGs; assign groups to channels in the CPS.|{0} groupes BrandMeister importés ; {1} doublons. Enregistrés comme TG numériques ; affectez les groupes aux canaux dans le CPS.|{0} BrandMeister-Gruppen importiert; {1} Duplikate. Als numerische TG gespeichert; Gruppen im CPS den Kanälen zuweisen.
{0} contactos privados anadidos; {1} duplicados omitidos. Guarda el binario en el editor. Sin escritura en la radio.|{0} private contacts added; {1} duplicates omitted. Save the binary in the editor. No writing to the radio.|{0} contacts privés ajoutés ; {1} doublons omis. Enregistrez le binaire dans l’éditeur. Aucune écriture radio.|{0} private Kontakte hinzugefügt; {1} Duplikate ausgelassen. Binärdatei im Editor speichern. Kein Schreiben ins Gerät.
{0} memorias SAT/Doppler cargadas en la configuracion Quansheng local; {1} duplicadas. Guarda el binario. No se ha escrito la radio.|{0} SAT/Doppler memories loaded into local Quansheng configuration; {1} duplicates. Save the binary. Nothing written to radio.|{0} mémoires SAT/Doppler chargées dans la configuration Quansheng locale ; {1} doublons. Enregistrez le binaire. Aucune écriture radio.|{0} SAT-/Doppler-Speicher in lokale Quansheng-Konfiguration geladen; {1} Duplikate. Binärdatei speichern. Nichts ins Gerät geschrieben.
CSV CHIRP solo RX exportado. Importalo y revisalo en un controlador compatible con tu modelo/firmware; no es un volcado binario ni una instalacion.|RX-only CHIRP CSV exported. Import and review with a driver compatible with your model/firmware; not a binary dump or installation.|CSV CHIRP RX uniquement exporté. Importez et vérifiez avec un pilote compatible avec votre modèle/firmware ; ni image binaire ni installation.|CHIRP-CSV nur RX exportiert. Mit zum Modell/zur Firmware passendem Treiber importieren und prüfen; kein Binärabbild oder Installation.
{0} satelite anadido, {1} actualizado. Guarda el binario; la escritura en la radio sigue protegida por el respaldo verificado.|{0} satellite added, {1} updated. Save the binary; radio writing remains protected by verified backup.|{0} satellite ajouté, {1} mis à jour. Enregistrez le binaire ; l’écriture radio reste protégée par la sauvegarde vérifiée.|{0} Satellit hinzugefügt, {1} aktualisiert. Binärdatei speichern; Geräteschreiben bleibt durch geprüfte Sicherung geschützt.
Plan reabierto y pases recalculados para la hora actual. No se instala en la radio ni graba audio.|Plan reopened and passes recalculated for the current time. No radio installation or audio recording.|Plan rouvert et passages recalculés pour l’heure actuelle. Aucune installation radio ni capture audio.|Plan erneut geöffnet und Überflüge für aktuelle Zeit berechnet. Keine Geräteinstallation oder Audioaufnahme.
Plan de pases escrito y cerrado en el archivo elegido. Contiene tu posicion.|Pass plan written and closed in the selected file. Contains your location.|Plan de passages écrit et fermé dans le fichier choisi. Contient votre position.|Überflugplan in gewählte Datei geschrieben und geschlossen. Enthält deinen Standort.
TLE y procedencia/licencia solicitados para descarga. Comprueba que el navegador haya guardado ambos archivos; no se ha instalado en la radio.|TLE and provenance/license download requested. Check that the browser saved both files; nothing installed on the radio.|Téléchargement TLE et provenance/licence demandé. Vérifiez que le navigateur a enregistré les deux fichiers ; aucune installation radio.|TLE- und Herkunfts-/Lizenzdownload angefordert. Speicherung beider Dateien im Browser prüfen; nichts auf Gerät installiert.
Destino cambiado: canales preparados y seleccion de contactos vaciados para no mezclar modelos.|Destination changed: staged channels and contact selection cleared to avoid mixing models.|Destination modifiée : canaux préparés et sélection de contacts vidés pour éviter de mélanger les modèles.|Ziel geändert: Vorbereitete Kanäle und Kontaktauswahl geleert, um Modelle nicht zu vermischen.
{0}: deteniendo y solicitando RX nominal...|{0}: stopping and requesting nominal RX…|{0} : arrêt et demande de RX nominale…|{0}: Stoppen und nominelles RX anfordern…
{0}. RX nominal confirmado por software; sin medida RF.|{0}. Nominal RX confirmed by software; no RF measurement.|{0}. RX nominale confirmée par logiciel ; sans mesure RF.|{0}. Nominelles RX durch Software bestätigt; keine RF-Messung.
{0}: RX {1} MHz; elevacion {2} grados; {3}. Solo RX, confirmacion software.|{0}: RX {1} MHz; elevation {2} degrees; {3}. RX only, software confirmation.|{0} : RX {1} MHz ; élévation {2} degrés ; {3}. RX uniquement, confirmation logicielle.|{0}: RX {1} MHz; Elevation {2} Grad; {3}. Nur RX, Softwarebestätigung.
{0} frecuencias FM compatibles; {1} modos/rangos no compatibles excluidos. {2}|{0} compatible FM frequencies; {1} unsupported modes/ranges excluded. {2}|{0} fréquences FM compatibles ; {1} modes/plages incompatibles exclus. {2}|{0} kompatible FM-Frequenzen; {1} nicht unterstützte Modi/Bereiche ausgeschlossen. {2}
Satelites en el codeplug local ({0}/25): {1}.|Satellites in local codeplug ({0}/25): {1}.|Satellites dans le codeplug local ({0}/25) : {1}.|Satelliten im lokalen Codeplug ({0}/25): {1}.
{0} pases por encima de {1} grados en {2} h desde {3}. Epoca TLE: {4}. Horas UTC, no hora local. Sin escritura en la radio; para el Doppler prepara canales por tramos.|{0} passes above {1} degrees in {2} h from {3}. TLE epoch: {4}. UTC times, not local time. No writing to the radio; prepare stepped channels for Doppler.|{0} passages au-dessus de {1} degrés en {2} h depuis {3}. Époque TLE : {4}. Heures UTC, pas locales. Aucune écriture radio ; préparez des canaux échelonnés pour le Doppler.|{0} Überflüge über {1} Grad in {2} h ab {3}. TLE-Epoche: {4}. UTC-Zeiten, keine Ortszeit. Kein Schreiben ins Gerät; gestufte Doppler-Kanäle vorbereiten.
{0} / {1}. TLE del plan local validado; no se ha consultado ningun proveedor.|{0} / {1}. Local plan TLE validated; no provider queried.|{0} / {1}. TLE du plan local validé ; aucun fournisseur consulté.|{0} / {1}. TLE des lokalen Plans geprüft; kein Anbieter abgefragt.
{0} visibles de {1}; {2} excluidos. {3} Data courtesy of RepeaterBook.com.|{0} visible of {1}; {2} excluded. {3} Data courtesy of RepeaterBook.com.|{0} visibles sur {1} ; {2} exclus. {3} Data courtesy of RepeaterBook.com.|{0} von {1} sichtbar; {2} ausgeschlossen. {3} Data courtesy of RepeaterBook.com.
LCD en directo · {0} · LED RX encendido · LED TX encendido|Live LCD · {0} · RX LED on · TX LED on|LCD en direct · {0} · LED RX allumée · LED TX allumée|Live-LCD · {0} · RX-LED an · TX-LED an
LCD en directo · {0} · LED RX encendido · LED TX apagado|Live LCD · {0} · RX LED on · TX LED off|LCD en direct · {0} · LED RX allumée · LED TX éteinte|Live-LCD · {0} · RX-LED an · TX-LED aus
LCD en directo · {0} · LED RX apagado · LED TX encendido|Live LCD · {0} · RX LED off · TX LED on|LCD en direct · {0} · LED RX éteinte · LED TX allumée|Live-LCD · {0} · RX-LED aus · TX-LED an
LCD en directo · {0} · LED RX apagado · LED TX apagado|Live LCD · {0} · RX LED off · TX LED off|LCD en direct · {0} · LED RX éteinte · LED TX éteinte|Live-LCD · {0} · RX-LED aus · TX-LED aus
{0} registros recibidos (maximo 512). Historial recibido. Sin fecha UTC: la radio no la proporciona.|{0} records received (maximum 512). History received. No UTC date: radio does not provide it.|{0} enregistrements reçus (maximum 512). Historique reçu. Sans date UTC : la radio ne la fournit pas.|{0} Einträge empfangen (maximal 512). Verlauf empfangen. Kein UTC-Datum: Gerät liefert es nicht.
{0} registros recibidos (maximo 512). Registro deshabilitado en la radio. Sin fecha UTC: la radio no la proporciona.|{0} records received (maximum 512). Logging disabled on radio. No UTC date: radio does not provide it.|{0} enregistrements reçus (maximum 512). Journal désactivé sur la radio. Sans date UTC : la radio ne la fournit pas.|{0} Einträge empfangen (maximal 512). Protokollierung am Gerät deaktiviert. Kein UTC-Datum: Gerät liefert es nicht.
{0} registros recibidos (maximo 512). Recepcion/transmision activa. Sin fecha UTC: la radio no la proporciona.|{0} records received (maximum 512). Reception/transmission active. No UTC date: radio does not provide it.|{0} enregistrements reçus (maximum 512). Réception/émission active. Sans date UTC : la radio ne la fournit pas.|{0} Einträge empfangen (maximal 512). Empfang/Senden aktiv. Kein UTC-Datum: Gerät liefert es nicht.
{0} registros recibidos (maximo 512). Sin actividad actual. Sin fecha UTC: la radio no la proporciona.|{0} records received (maximum 512). No current activity. No UTC date: radio does not provide it.|{0} enregistrements reçus (maximum 512). Aucune activité actuelle. Sans date UTC : la radio ne la fournit pas.|{0} Einträge empfangen (maximal 512). Keine aktuelle Aktivität. Kein UTC-Datum: Gerät liefert es nicht.
{0} (larga) enviada; sin confirmacion de ejecucion. Comprueba LCD. Habilita de nuevo para otra tecla.|{0} (long press) sent; execution not confirmed. Check LCD. Enable again for another key.|{0} (appui long) envoyé ; exécution non confirmée. Vérifiez le LCD. Réactivez pour une autre touche.|{0} (langer Tastendruck) gesendet; Ausführung nicht bestätigt. LCD prüfen. Für weitere Taste neu aktivieren.
{0} (corta) enviada; sin confirmacion de ejecucion. Comprueba LCD. Habilita de nuevo para otra tecla.|{0} (short press) sent; execution not confirmed. Check LCD. Enable again for another key.|{0} (appui court) envoyé ; exécution non confirmée. Vérifiez le LCD. Réactivez pour une autre touche.|{0} (kurzer Tastendruck) gesendet; Ausführung nicht bestätigt. LCD prüfen. Für weitere Taste neu aktivieren.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Si|Yes|Oui|Ja
No|No|Non|Nein
Todas|All|Toutes|Alle
Todas (excluido)|All (excluded)|Toutes (exclu)|Alle (ausgeschlossen)
{0} (excluido)|{0} (excluded)|{0} (exclu)|{0} (ausgeschlossen)
Modulacion {0}|Modulation {0}|Modulation {0}|Modulation {0}
Desconocido|Unknown|Inconnu|Unbekannt
ENCENDIDO|POWER ON|MISE SOUS TENSION|EINSCHALTEN
M (protegido)|M (protected)|M (protégé)|M (geschützt)
Cabecera valida|Valid header|En-tête valide|Gültiger Header
Incompleto|Incomplete|Incomplet|Unvollständig
Tamano invalido|Invalid size|Taille invalide|Ungültige Größe
CRC invalido|Invalid CRC|CRC invalide|Ungültige CRC
Error SPI|SPI error|Erreur SPI|SPI-Fehler
Slot invalido|Invalid slot|Slot invalide|Ungültiger Slot
Sin autorizacion|Not authorized|Sans autorisation|Nicht autorisiert
Error RAM|RAM error|Erreur RAM|RAM-Fehler
Protegido|Protected|Protégé|Geschützt
CRC correcto: {0}|CRC correct: {0}|CRC correct : {0}|CRC korrekt: {0}
Valida|Valid|Valide|Gültig
Hueco fuera de rango|Position out of range|Emplacement hors plage|Platz außerhalb des Bereichs
Vacio|Empty|Vide|Leer
ABI/API incompatible con este firmware|ABI/API incompatible with this firmware|ABI/API incompatible avec ce firmware|ABI/API mit dieser Firmware inkompatibel
Incompleta|Incomplete|Incomplète|Unvollständig
VMA incorrecta|Incorrect VMA|VMA incorrecte|Falsche VMA
Autorizacion rechazada|Authorization rejected|Autorisation refusée|Autorisierung abgelehnt
Falta una capacidad del firmware|Missing firmware capability|Capacité du firmware manquante|Firmware-Fähigkeit fehlt
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
Leer guia y limites del FTX-1|Read the FTX-1 guide and limitations|Lire le guide et les limites du FTX-1|FTX-1-Anleitung und Einschränkungen lesen
Memorias y configuracion del Yaesu FTX-1|Memories and configuration of the Yaesu FTX-1|Mémoires et configuration du Yaesu FTX-1|Speicher und Konfiguration des Yaesu FTX-1
Lee, edita y copia memorias y la configuracion del menu por CAT USB, con copia previa y simulacion antes de escribir.|Reads, edits and copies memories and menu configuration over USB CAT, with a prior backup and a simulation before writing.|Lit, modifie et copie les mémoires et la configuration du menu par CAT USB, avec sauvegarde préalable et simulation avant l’écriture.|Liest, bearbeitet und kopiert Speicher und Menükonfiguration per USB-CAT, mit vorheriger Sicherung und Simulation vor dem Schreiben.
Entrar al editor FTX-1|Open FTX-1 editor|Ouvrir l’éditeur FTX-1|FTX-1-Editor öffnen
Lee, edita, copia y escribe las memorias y los ajustes del menu (EX) por CAT sobre el puerto USB. Cada escritura se verifica volviendo a leer la radio.|Read, edit, copy and write the memories and menu (EX) settings over CAT on the USB port. Every write is verified by reading the radio back.|Lisez, modifiez, copiez et écrivez les mémoires et les réglages du menu (EX) par CAT via le port USB. Chaque écriture est vérifiée en relisant la radio.|Speicher und Menüeinstellungen (EX) per CAT über den USB-Anschluss lesen, bearbeiten, kopieren und schreiben. Jeder Schreibvorgang wird durch erneutes Auslesen des Funkgeräts überprüft.
Antes de conectar|Before connecting|Avant de connecter|Vor dem Verbinden
La radio crea dos puertos CP210x: Enhanced COM Port (CAT-1, de fabrica 38400) y Standard COM Port (CAT-2, de fabrica 4800). Se requiere el firmware MAIN 1.08 o posterior. Cierra antes cualquier otro programa que use el puerto CAT.|The radio creates two CP210x ports: Enhanced COM Port (CAT-1, factory 38400) and Standard COM Port (CAT-2, factory 4800). MAIN firmware 1.08 or later is required. First close any other program that uses the CAT port.|La radio crée deux ports CP210x : Enhanced COM Port (CAT-1, 38400 par défaut) et Standard COM Port (CAT-2, 4800 par défaut). Le firmware MAIN 1.08 ou ultérieur est requis. Fermez d’abord tout autre programme qui utilise le port CAT.|Das Funkgerät legt zwei CP210x-Ports an: Enhanced COM Port (CAT-1, Werkseinstellung 38400) und Standard COM Port (CAT-2, Werkseinstellung 4800). Die MAIN-Firmware 1.08 oder neuer ist erforderlich. Schließe zuerst jedes andere Programm, das den CAT-Port verwendet.
Descarga siempre la copia de seguridad antes de escribir. La frecuencia de tono, el codigo DCS y el ancho del desplazamiento de repetidor no forman parte de MR/MW: son ajustes FM globales del menu (RPT SHIFT, TONE FREQ, DCS CODE).|Always download the backup before writing. The tone frequency, the DCS code and the repeater offset width are not part of MR/MW: they are global FM settings in the menu (RPT SHIFT, TONE FREQ, DCS CODE).|Téléchargez toujours la sauvegarde avant d’écrire. La fréquence de tonalité, le code DCS et la largeur du décalage de relais ne font pas partie de MR/MW : ce sont des réglages FM globaux du menu (RPT SHIFT, TONE FREQ, DCS CODE).|Lade vor dem Schreiben immer die Sicherung herunter. Tonfrequenz, DCS-Code und Ablagebreite des Relais gehören nicht zu MR/MW: Es sind globale FM-Einstellungen im Menü (RPT SHIFT, TONE FREQ, DCS CODE).
1. Conexion|1. Connection|1. Connexion|1. Verbindung
Velocidad CAT (baudios)|CAT speed (baud)|Vitesse CAT (bauds)|CAT-Geschwindigkeit (Baud)
La velocidad debe coincidir con CAT-1 RATE o CAT-2 RATE de la radio, segun el puerto elegido.|The speed must match the radio's CAT-1 RATE or CAT-2 RATE, depending on the selected port.|La vitesse doit correspondre à CAT-1 RATE ou CAT-2 RATE de la radio, selon le port choisi.|Die Geschwindigkeit muss je nach gewähltem Port mit CAT-1 RATE oder CAT-2 RATE des Funkgeräts übereinstimmen.
2. Memorias|2. Memories|2. Mémoires|2. Speicher
Desde el canal|From channel|Depuis le canal|Ab Kanal
Hasta el canal|To channel|Jusqu’au canal|Bis Kanal
Leer memorias|Read memories|Lire les mémoires|Speicher lesen
Canales de memoria 1-999. Un canal sin programar se muestra vacio y no se puede dejar vacio de nuevo: no hay borrado documentado.|Memory channels 1-999. An unprogrammed channel is shown empty and cannot be made empty again: no erase command is documented.|Canaux mémoire 1-999. Un canal non programmé s’affiche vide et ne peut pas être vidé à nouveau : aucune commande d’effacement n’est documentée.|Speicherkanäle 1-999. Ein nicht programmierter Kanal wird leer angezeigt und kann nicht erneut geleert werden: Ein Löschbefehl ist nicht dokumentiert.
Tono|Tone|Tonalité|Ton
Desplazamiento|Shift|Décalage|Ablage
Clarificador|Clarifier|Clarificateur|Clarifier
Copiar canal|Copy channel|Copier le canal|Kanal kopieren
Canal origen|Source channel|Canal source|Quellkanal
Canal destino|Target channel|Canal cible|Zielkanal
Copia, CSV y escritura|Backup, CSV and writing|Sauvegarde, CSV et écriture|Sicherung, CSV und Schreiben
Descargar copia de memorias (JSON)|Download memories backup (JSON)|Télécharger la sauvegarde des mémoires (JSON)|Speichersicherung herunterladen (JSON)
Restaurar copia JSON|Restore JSON backup|Restaurer une sauvegarde JSON|JSON-Sicherung wiederherstellen
Exportar CSV|Export CSV|Exporter en CSV|CSV exportieren
Importar CSV (CHIRP u OpenGD77)|Import CSV (CHIRP or OpenGD77)|Importer un CSV (CHIRP ou OpenGD77)|CSV importieren (CHIRP oder OpenGD77)
Canal de inicio|Start channel|Canal de départ|Startkanal
Simular escritura (diferencias)|Simulate writing (differences)|Simuler l’écriture (différences)|Schreiben simulieren (Unterschiede)
Escribir cambios en la radio|Write changes to the radio|Écrire les modifications dans la radio|Änderungen in das Funkgerät schreiben
Para escribir: lee las memorias, descarga su copia y simula las diferencias actuales.|To write: read the memories, download their backup and simulate the current differences.|Pour écrire : lisez les mémoires, téléchargez leur sauvegarde et simulez les différences actuelles.|Zum Schreiben: Speicher lesen, deren Sicherung herunterladen und die aktuellen Unterschiede simulieren.
Campo|Field|Champ|Feld
3. Configuracion del equipo (menu)|3. Radio configuration (menu)|3. Configuration de l’appareil (menu)|3. Gerätekonfiguration (Menü)
4. Control remoto (CAT)|4. Remote control (CAT)|4. Commande à distance (CAT)|4. Fernsteuerung (CAT)
AGC|AGC|AGC|AGC
Ancho de banda: indice 00-23 (Tabla 5 del manual)|Bandwidth: index 00-23 (manual Table 5)|Bande passante : indice 00-23 (tableau 5 du manuel)|Bandbreite: Index 00-23 (Tabelle 5 des Handbuchs)
Desplazamiento IF (-1200 a +1200 Hz)|IF shift (-1200 to +1200 Hz)|Décalage FI (-1200 à +1200 Hz)|ZF-Verschiebung (-1200 bis +1200 Hz)
Ganancia AF (0-255)|AF gain (0-255)|Gain BF (0-255)|NF-Verstärkung (0-255)
Ganancia RF (0-255)|RF gain (0-255)|Gain HF (0-255)|HF-Verstärkung (0-255)
Lado|Side|Côté|Seite
Leer|Read|Lire|Lesen
MAIN|MAIN|MAIN|MAIN
SUB|SUB|SUB|SUB
Pre-amplificador HF/50|HF/50 preamplifier|Préamplificateur HF/50|HF/50-Vorverstärker
Pre-amplificador VHF|VHF preamplifier|Préamplificateur VHF|VHF-Vorverstärker
Pre-amplificador UHF|UHF preamplifier|Préamplificateur UHF|UHF-Vorverstärker
Squelch (0-255)|Squelch (0-255)|Squelch (0-255)|Squelch (0-255)
Grupo del menu|Menu group|Groupe du menu|Menügruppe
Leer configuracion|Read configuration|Lire la configuration|Konfiguration lesen
Los elementos de solo lectura (por ejemplo CAT-1 RATE) nunca se escriben: pueden cortar el enlace CAT o son valores de calibracion.|Read-only items (for example CAT-1 RATE) are never written: they can cut the CAT link or are calibration values.|Les éléments en lecture seule (par exemple CAT-1 RATE) ne sont jamais écrits : ils peuvent couper la liaison CAT ou sont des valeurs d’étalonnage.|Schreibgeschützte Elemente (zum Beispiel CAT-1 RATE) werden nie geschrieben: Sie können die CAT-Verbindung trennen oder sind Kalibrierwerte.
Ajuste|Setting|Réglage|Einstellung
Valor|Value|Valeur|Wert
Descargar copia de configuracion (JSON)|Download configuration backup (JSON)|Télécharger la sauvegarde de la configuration (JSON)|Konfigurationssicherung herunterladen (JSON)
Restaurar copia de configuracion JSON|Restore configuration JSON backup|Restaurer une sauvegarde de configuration JSON|JSON-Konfigurationssicherung wiederherstellen
Simular escritura de configuracion (diferencias)|Simulate configuration writing (differences)|Simuler l’écriture de la configuration (différences)|Konfiguration schreiben simulieren (Unterschiede)
Escribir configuracion en la radio|Write configuration to the radio|Écrire la configuration dans la radio|Konfiguration in das Funkgerät schreiben
Todos los grupos|All groups|Tous les groupes|Alle Gruppen
No disponible|Not available|Non disponible|Nicht verfügbar
Sin leer|Not read|Non lu|Nicht gelesen
Solo lectura|Read only|Lecture seule|Schreibgeschützt
misma forma que el valor leído|same form as the value read|même forme que la valeur lue|gleiche Form wie der gelesene Wert
Direccion del clarificador|Clarifier direction|Direction du clarificateur|Clarifier-Richtung
Offset del clarificador|Clarifier offset|Décalage du clarificateur|Clarifier-Offset
Clarificador RX|RX clarifier|Clarificateur RX|RX-Clarifier
Clarificador TX|TX clarifier|Clarificateur TX|TX-Clarifier
Actualizar medidores cada 1 s|Update meters every 1 s|Actualiser les mesures chaque seconde|Messwerte jede Sekunde aktualisieren
Atenuador RF (ATT)|RF attenuator (ATT)|Atténuateur RF (ATT)|HF-Abschwächer (ATT)
Reductor de impulsos NB (0 = OFF, 1-10)|Noise blanker NB (0 = OFF, 1-10)|Réducteur d’impulsions NB (0 = OFF, 1-10)|Impulsstörungsunterdrücker NB (0 = OFF, 1-10)
Reduccion de ruido DNR (0 = OFF, 1-10)|Noise reduction DNR (0 = OFF, 1-10)|Réduction de bruit DNR (0 = OFF, 1-10)|Rauschminderung DNR (0 = OFF, 1-10)
Notch automatico|Auto notch|Notch automatique|Automatischer Notch
Filtro estrecho (NAR)|Narrow filter (NAR)|Filtre étroit (NAR)|Schmalfilter (NAR)
Notch manual|Manual notch|Notch manuel|Manueller Notch
Frecuencia del notch manual (10-3200 Hz, pasos de 10)|Manual notch frequency (10-3200 Hz, 10 Hz steps)|Fréquence du notch manuel (10-3200 Hz, pas de 10)|Frequenz des manuellen Notch (10-3200 Hz, 10-Hz-Schritte)
Clarificador de recepcion|Receive clarifier|Clarificateur de réception|Empfangs-Clarifier
Offset del clarificador (-9999 a +9999 Hz)|Clarifier offset (-9999 to +9999 Hz)|Décalage du clarificateur (-9999 à +9999 Hz)|Clarifier-Offset (-9999 bis +9999 Hz)
Velocidad CW (4-60 WPM)|CW speed (4-60 WPM)|Vitesse CW (4-60 WPM)|CW-Geschwindigkeit (4-60 WPM)
Bloqueo del panel|Panel lock|Verrouillage du panneau|Bedienfeldsperre
5. VFO|5. VFO|5. VFO|5. VFO
Leer VFO|Read VFO|Lire le VFO|VFO lesen
VFO A (MHz)|VFO A (MHz)|VFO A (MHz)|VFO A (MHz)
Fijar VFO A|Set VFO A|Régler le VFO A|VFO A setzen
VFO B (MHz)|VFO B (MHz)|VFO B (MHz)|VFO B (MHz)
Fijar VFO B|Set VFO B|Régler le VFO B|VFO B setzen
Modo MAIN|MAIN mode|Mode MAIN|MAIN-Modus
Split (ST)|Split (ST)|Split (ST)|Split (ST)
Leyendo control remoto...|Reading remote control...|Lecture de la commande à distance...|Fernsteuerung wird gelesen...
Control remoto leido.|Remote control read.|Commande à distance lue.|Fernsteuerung gelesen.
Leyendo VFO...|Reading VFO...|Lecture du VFO...|VFO wird gelesen...
VFO leido.|VFO read.|VFO lu.|VFO gelesen.
Canal vacio|Empty channel|Canal vide|Leerer Kanal
Frecuencia MHz canal {0}|Frequency MHz channel {0}|Fréquence MHz canal {0}|Frequenz MHz Kanal {0}
Modo canal {0}|Mode channel {0}|Mode canal {0}|Modus Kanal {0}
Nombre canal {0}|Name channel {0}|Nom canal {0}|Name Kanal {0}
Tono canal {0}|Tone channel {0}|Tonalité canal {0}|Ton Kanal {0}
Desplazamiento canal {0}|Shift channel {0}|Décalage canal {0}|Ablage Kanal {0}
Error: {0}|Error: {0}|Erreur : {0}|Fehler: {0}
Conectando con el FTX-1...|Connecting to the FTX-1...|Connexion au FTX-1...|Verbindung zum FTX-1 wird hergestellt...
Conectado al FTX-1.|Connected to the FTX-1.|Connecté au FTX-1.|Mit dem FTX-1 verbunden.
Desconectado.|Disconnected.|Déconnecté.|Getrennt.
Conexion perdida: {0}|Connection lost: {0}|Connexion perdue : {0}|Verbindung verloren: {0}
Ya hay una conexion abierta.|A connection is already open.|Une connexion est déjà ouverte.|Es ist bereits eine Verbindung geöffnet.
Hay otra operacion en curso.|Another operation is in progress.|Une autre opération est en cours.|Ein anderer Vorgang läuft bereits.
No hay conexion con la radio.|There is no connection to the radio.|Il n’y a pas de connexion avec la radio.|Es besteht keine Verbindung zum Funkgerät.
Leyendo memorias...|Reading memories...|Lecture des mémoires...|Speicher werden gelesen...
Memorias leidas: {0} canales, {1} vacios. Descarga la copia antes de escribir.|Memories read: {0} channels, {1} empty. Download the backup before writing.|Mémoires lues : {0} canaux, {1} vides. Téléchargez la sauvegarde avant d’écrire.|Speicher gelesen: {0} Kanäle, {1} leer. Lade vor dem Schreiben die Sicherung herunter.
Canal {0} copiado al canal {1}. La radio no se modifica hasta escribir.|Channel {0} copied to channel {1}. The radio is not modified until you write.|Canal {0} copié vers le canal {1}. La radio n’est pas modifiée avant l’écriture.|Kanal {0} wurde in Kanal {1} kopiert. Das Funkgerät wird erst beim Schreiben verändert.
Descarga solicitada: {0}.|Download requested: {0}.|Téléchargement demandé : {0}.|Download angefordert: {0}.
Copia cargada en la tabla (la radio no se modifica).|Backup loaded into the table (the radio is not modified).|Sauvegarde chargée dans le tableau (la radio n’est pas modifiée).|Sicherung in die Tabelle geladen (das Funkgerät wird nicht verändert).
La copia no es de memorias.|The backup is not a memories backup.|La sauvegarde n’est pas une sauvegarde de mémoires.|Die Sicherung ist keine Speichersicherung.
{0} canales importados, {1} rechazados. La radio no se modifica hasta escribir.|{0} channels imported, {1} rejected. The radio is not modified until you write.|{0} canaux importés, {1} rejetés. La radio n’est pas modifiée avant l’écriture.|{0} Kanäle importiert, {1} abgelehnt. Das Funkgerät wird erst beim Schreiben verändert.
{0} canales con cambios. Revisa las diferencias antes de escribir.|{0} channels with changes. Review the differences before writing.|{0} canaux modifiés. Vérifiez les différences avant d’écrire.|{0} Kanäle mit Änderungen. Prüfe die Unterschiede vor dem Schreiben.
Sin diferencias: nada que escribir.|No differences: nothing to write.|Aucune différence : rien à écrire.|Keine Unterschiede: nichts zu schreiben.
Lee primero las memorias.|Read the memories first.|Lisez d’abord les mémoires.|Lies zuerst den Speicher.
Descarga primero la copia de las memorias leidas.|First download the backup of the memories that were read.|Téléchargez d’abord la sauvegarde des mémoires lues.|Lade zuerst die Sicherung des gelesenen Speichers herunter.
Simula primero las diferencias actuales.|First simulate the current differences.|Simulez d’abord les différences actuelles.|Simuliere zuerst die aktuellen Unterschiede.
Se van a escribir {0} canales en la radio. Cada canal se verifica releyendolo. Continuar?|{0} channels will be written to the radio. Each channel is verified by reading it back. Continue?|{0} canaux vont être écrits dans la radio. Chaque canal est vérifié par relecture. Continuer ?|{0} Kanäle werden in das Funkgerät geschrieben. Jeder Kanal wird durch erneutes Lesen überprüft. Fortfahren?
Escritura cancelada.|Writing cancelled.|Écriture annulée.|Schreiben abgebrochen.
Escribiendo {0} de {1}...|Writing {0} of {1}...|Écriture {0} sur {1}...|Schreibe {0} von {1}...
Escritura verificada: {0} canales. Descarga una copia nueva antes de volver a escribir.|Verified write: {0} channels. Download a new backup before writing again.|Écriture vérifiée : {0} canaux. Téléchargez une nouvelle sauvegarde avant de réécrire.|Schreibvorgang überprüft: {0} Kanäle. Lade vor erneutem Schreiben eine neue Sicherung herunter.
Leyendo configuracion...|Reading configuration...|Lecture de la configuration...|Konfiguration wird gelesen...
Configuracion leida: {0} elementos, {1} no disponibles. Descarga la copia antes de escribir.|Configuration read: {0} items, {1} not available. Download the backup before writing.|Configuration lue : {0} éléments, {1} non disponibles. Téléchargez la sauvegarde avant d’écrire.|Konfiguration gelesen: {0} Elemente, {1} nicht verfügbar. Lade vor dem Schreiben die Sicherung herunter.
La copia no es de configuracion.|The backup is not a configuration backup.|La sauvegarde n’est pas une sauvegarde de configuration.|Die Sicherung ist keine Konfigurationssicherung.
Copia de configuracion cargada: {0} ajustes (la radio no se modifica).|Configuration backup loaded: {0} settings (the radio is not modified).|Sauvegarde de configuration chargée : {0} réglages (la radio n’est pas modifiée).|Konfigurationssicherung geladen: {0} Einstellungen (das Funkgerät wird nicht verändert).
{0} ajustes con cambios. Revisa las diferencias antes de escribir.|{0} settings with changes. Review the differences before writing.|{0} réglages modifiés. Vérifiez les différences avant d’écrire.|{0} Einstellungen mit Änderungen. Prüfe die Unterschiede vor dem Schreiben.
Lee primero la configuracion.|Read the configuration first.|Lisez d’abord la configuration.|Lies zuerst die Konfiguration.
Descarga primero la copia de la configuracion leida.|First download the backup of the configuration that was read.|Téléchargez d’abord la sauvegarde de la configuration lue.|Lade zuerst die Sicherung der gelesenen Konfiguration herunter.
Se van a escribir {0} ajustes en la radio. Cada ajuste se verifica releyendolo. Continuar?|{0} settings will be written to the radio. Each setting is verified by reading it back. Continue?|{0} réglages vont être écrits dans la radio. Chaque réglage est vérifié par relecture. Continuer ?|{0} Einstellungen werden in das Funkgerät geschrieben. Jede Einstellung wird durch erneutes Lesen überprüft. Fortfahren?
Escritura de configuracion verificada: {0} ajustes. Descarga una copia nueva antes de volver a escribir.|Verified configuration write: {0} settings. Download a new backup before writing again.|Écriture de la configuration vérifiée : {0} réglages. Téléchargez une nouvelle sauvegarde avant de réécrire.|Konfiguration überprüft geschrieben: {0} Einstellungen. Lade vor erneutem Schreiben eine neue Sicherung herunter.
Frecuencia MHz no valida: usa hasta 6 decimales.|Invalid MHz frequency: use up to 6 decimals.|Fréquence MHz invalide : utilisez jusqu’à 6 décimales.|Ungültige MHz-Frequenz: höchstens 6 Dezimalstellen verwenden.
Canal fuera de rango 1-999.|Channel out of range 1-999.|Canal hors plage 1-999.|Kanal außerhalb des Bereichs 1-999.
Rango de canales no valido (1-999).|Invalid channel range (1-999).|Plage de canaux invalide (1-999).|Ungültiger Kanalbereich (1-999).
Memoria no válida.|Invalid memory.|Mémoire invalide.|Ungültiger Speicher.
Frecuencia fuera de 30000 Hz - 470000000 Hz.|Frequency outside 30000 Hz - 470000000 Hz.|Fréquence hors de 30000 Hz - 470000000 Hz.|Frequenz außerhalb von 30000 Hz - 470000000 Hz.
Direccion de clarificador no valida.|Invalid clarifier direction.|Direction du clarificateur invalide.|Ungültige Clarifier-Richtung.
Offset de clarificador fuera de 0-9990 Hz.|Clarifier offset outside 0-9990 Hz.|Décalage du clarificateur hors de 0-9990 Hz.|Clarifier-Offset außerhalb von 0-9990 Hz.
Estado de clarificador no valido.|Invalid clarifier state.|État du clarificateur invalide.|Ungültiger Clarifier-Zustand.
Modo no admitido por el FTX-1.|Mode not supported by the FTX-1.|Mode non pris en charge par le FTX-1.|Modus wird vom FTX-1 nicht unterstützt.
Tipo de canal no valido.|Invalid channel type.|Type de canal invalide.|Ungültiger Kanaltyp.
Modo de tono no valido.|Invalid tone mode.|Mode de tonalité invalide.|Ungültiger Tonmodus.
Desplazamiento no valido.|Invalid shift.|Décalage invalide.|Ungültige Ablage.
Respuesta MR no valida.|Invalid MR response.|Réponse MR invalide.|Ungültige MR-Antwort.
Respuesta MT no valida.|Invalid MT response.|Réponse MT invalide.|Ungültige MT-Antwort.
Respuesta MT de otro canal.|MT response from another channel.|Réponse MT d’un autre canal.|MT-Antwort eines anderen Kanals.
Respuesta MR de otro canal.|MR response from another channel.|Réponse MR d’un autre canal.|MR-Antwort eines anderen Kanals.
Nombre no valido: maximo 12 caracteres ASCII imprimibles, sin punto y coma.|Invalid name: at most 12 printable ASCII characters, no semicolon.|Nom invalide : 12 caractères ASCII imprimables au maximum, sans point-virgule.|Ungültiger Name: höchstens 12 druckbare ASCII-Zeichen, kein Semikolon.
Respuesta EX no valida.|Invalid EX response.|Réponse EX invalide.|Ungültige EX-Antwort.
Valor de menu con longitud incorrecta.|Menu value with incorrect length.|Valeur de menu de longueur incorrecte.|Menüwert mit falscher Länge.
Valor de menu no valido.|Invalid menu value.|Valeur de menu invalide.|Ungültiger Menüwert.
Longitud de valor de menu desconocida.|Unknown menu value length.|Longueur de la valeur de menu inconnue.|Länge des Menüwerts unbekannt.
Texto de menu no valido (ASCII imprimible).|Invalid menu text (printable ASCII).|Texte de menu invalide (ASCII imprimable).|Ungültiger Menütext (druckbares ASCII).
Valor con signo de menu no valido.|Invalid signed menu value.|Valeur de menu signée invalide.|Ungültiger vorzeichenbehafteter Menüwert.
Valor numerico de menu no valido.|Invalid numeric menu value.|Valeur numérique de menu invalide.|Ungültiger numerischer Menüwert.
Valor de menu fuera de las opciones.|Menu value outside the options.|Valeur de menu hors des options.|Menüwert außerhalb der Optionen.
Elemento de menu de solo lectura: no se escribe.|Read-only menu item: it is not written.|Élément de menu en lecture seule : il n’est pas écrit.|Schreibgeschütztes Menüelement: wird nicht geschrieben.
Tipo de copia no valido.|Invalid backup type.|Type de sauvegarde invalide.|Ungültiger Sicherungstyp.
Copia no reconocida: formato, version o tipo incorrectos.|Unrecognized backup: wrong format, version or type.|Sauvegarde non reconnue : format, version ou type incorrect.|Sicherung nicht erkannt: falsches Format, falsche Version oder falscher Typ.
Copia con datos no validos.|Backup with invalid data.|Sauvegarde contenant des données invalides.|Sicherung mit ungültigen Daten.
Copia con canales repetidos.|Backup with repeated channels.|Sauvegarde contenant des canaux répétés.|Sicherung mit wiederholten Kanälen.
Copia con elementos de menu desconocidos.|Backup with unknown menu items.|Sauvegarde contenant des éléments de menu inconnus.|Sicherung mit unbekannten Menüelementen.
Canal de inicio no valido (1-999).|Invalid start channel (1-999).|Canal de départ invalide (1-999).|Ungültiger Startkanal (1-999).
El CSV no contiene canales validos.|The CSV contains no valid channels.|Le CSV ne contient aucun canal valide.|Das CSV enthält keine gültigen Kanäle.
El CSV llegaria mas alla del canal 999.|The CSV would go beyond channel 999.|Le CSV dépasserait le canal 999.|Das CSV würde über Kanal 999 hinausgehen.
Origen y destino deben ser distintos.|Source and target must be different.|La source et la cible doivent être différentes.|Quelle und Ziel müssen verschieden sein.
El canal origen esta vacio.|The source channel is empty.|Le canal source est vide.|Der Quellkanal ist leer.
Comando CAT no valido.|Invalid CAT command.|Commande CAT invalide.|Ungültiger CAT-Befehl.
La radio no responde.|The radio is not responding.|La radio ne répond pas.|Das Funkgerät antwortet nicht.
Respuesta de la radio demasiado larga.|Radio response too long.|Réponse de la radio trop longue.|Antwort des Funkgeräts zu lang.
No es un FTX-1: respuesta ID inesperada ({0}).|Not an FTX-1: unexpected ID response ({0}).|Ce n’est pas un FTX-1 : réponse ID inattendue ({0}).|Kein FTX-1: unerwartete ID-Antwort ({0}).
El canal {0} esta vacio: no hay borrado documentado, no se puede escribir un canal vacio.|Channel {0} is empty: no erase is documented, an empty channel cannot be written.|Le canal {0} est vide : aucun effacement n’est documenté, un canal vide ne peut pas être écrit.|Kanal {0} ist leer: Ein Löschen ist nicht dokumentiert, ein leerer Kanal kann nicht geschrieben werden.
Verificacion fallida en el canal {0}: la radio no coincide con lo escrito.|Verification failed on channel {0}: the radio does not match what was written.|Échec de la vérification du canal {0} : la radio ne correspond pas à ce qui a été écrit.|Überprüfung von Kanal {0} fehlgeschlagen: Das Funkgerät stimmt nicht mit dem Geschriebenen überein.
Verificacion fallida en el menu {0}: la radio no coincide con lo escrito.|Verification failed on menu item {0}: the radio does not match what was written.|Échec de la vérification du menu {0} : la radio ne correspond pas à ce qui a été écrit.|Überprüfung des Menüelements {0} fehlgeschlagen: Das Funkgerät stimmt nicht mit dem Geschriebenen überein.
- (sin documentar)|- (undocumented)|- (non documenté)|- (nicht dokumentiert)
Canal {0}: modo sin documentar en el manual; elige un modo antes de escribir.|Channel {0}: mode undocumented in the manual; choose a mode before writing.|Canal {0} : mode non documenté dans le manuel ; choisissez un mode avant d’écrire.|Kanal {0}: Betriebsart im Handbuch nicht dokumentiert; wähle vor dem Schreiben eine Betriebsart.
`.trim().split("\n").map(line => line.split("|")));
  // Simplified installer flow: connect button, detected radio, quick actions, advanced section, CAT RX guide.
  entries.push(...`
Conectar radio|Connect radio|Connecter la radio|Funkgerät verbinden
Conecta tu radio.|Connect your radio.|Connectez votre radio.|Verbinde dein Funkgerät.
Sin complicaciones.|No hassle.|Sans complications.|Ohne Aufwand.
Pulsa el botón, elige tu familia y la web reconoce tu radio. Antes de escribir nada se guarda una copia.|Press the button, pick your family and the web recognises your radio. A backup is saved before anything is written.|Appuyez sur le bouton, choisissez votre famille et le site reconnaît votre radio. Une copie est enregistrée avant toute écriture.|Drücke die Taste, wähle deine Familie und die Webseite erkennt dein Funkgerät. Vor jedem Schreiben wird eine Sicherung angelegt.
Primeros pasos y ayuda|Getting started and help|Premiers pas et aide|Erste Schritte und Hilfe
Edita canales FM y DMR de tu radio OpenGD77.|Edit FM and DMR channels on your OpenGD77 radio.|Modifiez les canaux FM et DMR de votre radio OpenGD77.|Bearbeite FM- und DMR-Kanäle deines OpenGD77-Funkgeräts.
Instala firmware, guarda copias, edita canales y sigue satélites.|Install firmware, save backups, edit channels and follow satellites.|Installez un firmware, sauvegardez, modifiez les canaux et suivez les satellites.|Firmware installieren, Sicherungen anlegen, Kanäle bearbeiten und Satelliten verfolgen.
Prepara canales FM/DMR y AM aérea. Sin USB.|Prepare FM/DMR and aviation AM channels. No USB.|Préparez des canaux FM/DMR et AM aviation. Sans USB.|Bereite FM/DMR- und Flug-AM-Kanäle vor. Ohne USB.
Lee, edita y copia memorias y menú por CAT USB.|Read, edit and copy memories and menu over USB CAT.|Lisez, modifiez et copiez mémoires et menu par CAT USB.|Speicher und Menü per USB-CAT lesen, bearbeiten und kopieren.
Conecta|Connect|Connecter|Verbinden
Elige tu familia y pulsa Conectar radio.|Pick your family and press Connect radio.|Choisissez votre famille et appuyez sur Connecter la radio.|Wähle deine Familie und drücke Funkgerät verbinden.
Reconocemos tu radio|We recognise your radio|Nous reconnaissons votre radio|Wir erkennen dein Funkgerät
Verás su nombre y su firmware.|You will see its name and firmware.|Vous verrez son nom et son firmware.|Du siehst Name und Firmware.
Elige una acción|Pick an action|Choisissez une action|Wähle eine Aktion
Sin copia verificada, no se escribe.|Nothing is written without a verified backup.|Sans copie vérifiée, rien n’est écrit.|Ohne geprüfte Sicherung wird nichts geschrieben.
Conecta tu radio|Connect your radio|Connectez votre radio|Verbinde dein Funkgerät
Elige el modelo y pulsa Conectar radio. Antes de escribir se guarda una copia.|Choose the model and press Connect radio. A backup is saved before writing.|Choisissez le modèle et appuyez sur Connecter la radio. Une copie est enregistrée avant l’écriture.|Wähle das Modell und drücke Funkgerät verbinden. Vor dem Schreiben wird eine Sicherung angelegt.
Tu radio|Your radio|Votre radio|Dein Funkgerät
Radio detectada: ninguna.|Detected radio: none.|Radio détectée : aucune.|Erkanntes Funkgerät: keines.
Radio detectada: {0} · firmware {1}|Detected radio: {0} · firmware {1}|Radio détectée : {0} · firmware {1}|Erkanntes Funkgerät: {0} · Firmware {1}
Al conectar, aquí verás las acciones para tu radio.|After connecting, the actions for your radio appear here.|Après la connexion, les actions pour votre radio apparaissent ici.|Nach dem Verbinden erscheinen hier die Aktionen für dein Funkgerät.
¿Qué quieres hacer?|What do you want to do?|Que voulez-vous faire ?|Was möchtest du tun?
Avanzado|Advanced|Avancé|Erweitert
Copia de seguridad|Backup|Sauvegarde|Sicherung
Guarda una copia de tu radio y revisa las anteriores.|Save a copy of your radio and review earlier ones.|Enregistrez une copie de votre radio et consultez les précédentes.|Speichere eine Kopie deines Funkgeräts und sieh frühere an.
Pon un firmware F4HWN oficial o propio en la radio.|Put an official or your own F4HWN firmware on the radio.|Installez un firmware F4HWN officiel ou le vôtre sur la radio.|Spiele eine offizielle oder eigene F4HWN-Firmware auf das Funkgerät.
Lee, edita y envía los canales de tu radio.|Read, edit and send your radio channels.|Lisez, modifiez et envoyez les canaux de votre radio.|Lies, bearbeite und sende die Kanäle deines Funkgeräts.
CAT / Satélite|CAT / Satellite|CAT / Satellite|CAT / Satellit
Sintoniza la radio siguiendo un satélite.|Tune the radio while following a satellite.|Accordez la radio en suivant un satellite.|Stimme das Funkgerät beim Verfolgen eines Satelliten ab.
Lee, edita y guarda los canales de la radio.|Read, edit and save the radio channels.|Lisez, modifiez et enregistrez les canaux de la radio.|Lies, bearbeite und speichere die Kanäle des Funkgeräts.
Repetidores y contactos|Repeaters and contacts|Relais et contacts|Relais und Kontakte
Busca repetidores y prepara contactos.|Find repeaters and prepare contacts.|Trouvez des relais et préparez des contacts.|Finde Relais und bereite Kontakte vor.
Satélite|Satellite|Satellite|Satellit
Calcula pases y prepara las memorias del satélite.|Compute passes and prepare satellite memories.|Calculez les passages et préparez les mémoires du satellite.|Berechne Überflüge und bereite die Satellitenspeicher vor.
Mostrar opciones avanzadas|Show advanced options|Afficher les options avancées|Erweiterte Optionen anzeigen
Ocultar opciones avanzadas|Hide advanced options|Masquer les options avancées|Erweiterte Optionen ausblenden
Comprobar CAT|Check CAT|Vérifier CAT|CAT prüfen
Sintonizar RX y mantener|Tune RX and hold|Accorder RX et maintenir|RX abstimmen und halten
Consultar CAT RX|Query CAT RX|Interroger CAT RX|CAT RX abfragen
Sintonizar CAT RX|Tune CAT RX|Accorder CAT RX|CAT RX abstimmen
Restaurar RX nominal CAT|Restore nominal CAT RX|Restaurer RX nominal CAT|Nominalen CAT-RX wiederherstellen
Guia para habilitar CAT RX|Guide to enable CAT RX|Guide pour activer CAT RX|Anleitung zum Aktivieren von CAT RX
Abre SAT RX.|Open SAT RX.|Ouvrez SAT RX.|Öffne SAT RX.
El firmware Satelites lo abre al encender; si saliste con EXIT, pulsa la tecla lateral asignada a SAT RX (Menu, Acciones).|The Satellites firmware opens it at power-on; if you left with EXIT, press the side key assigned to SAT RX (Menu, Actions).|Le firmware Satellites l’ouvre à l’allumage ; si vous avez quitté avec EXIT, appuyez sur la touche latérale assignée à SAT RX (Menu, Actions).|Die Satelliten-Firmware öffnet es beim Einschalten; wenn du mit EXIT verlassen hast, drücke die seitliche Taste für SAT RX (Menü, Aktionen).
Pulsa 8.|Press 8.|Appuyez sur 8.|Drücke 8.
La radio debe mostrar CAT READY RX.|The radio must show CAT READY RX.|La radio doit afficher CAT READY RX.|Das Funkgerät muss CAT READY RX anzeigen.
Sintoniza aqui.|Tune here.|Accordez ici.|Hier abstimmen.
La pagina renueva el permiso cada 1 s y confirma la frecuencia leida de la radio.|The page renews the permission every 1 s and confirms the frequency read from the radio.|La page renouvelle l’autorisation chaque seconde et confirme la fréquence lue sur la radio.|Die Seite erneuert die Erlaubnis jede Sekunde und bestätigt die vom Funkgerät gelesene Frequenz.
Estado CAT: sin comprobar.|CAT status: not checked.|État CAT : non vérifié.|CAT-Status: nicht geprüft.
Estado CAT: ARMADO (CAT READY RX). Ya puedes sintonizar.|CAT status: ARMED (CAT READY RX). You can tune now.|État CAT : ARMÉ (CAT READY RX). Vous pouvez accorder.|CAT-Status: ARMIERT (CAT READY RX). Du kannst jetzt abstimmen.
Estado CAT: NO armado. Sigue los pasos 1 y 2 en la radio; la pagina espera y no hace falta reconectar.|CAT status: NOT armed. Follow steps 1 and 2 on the radio; the page waits and no reconnect is needed.|État CAT : NON armé. Suivez les étapes 1 et 2 sur la radio ; la page attend, inutile de se reconnecter.|CAT-Status: NICHT armiert. Folge den Schritten 1 und 2 am Funkgerät; die Seite wartet, ein erneutes Verbinden ist nicht nötig.
Esperando a que armes CAT con 8 en SAT RX (se comprueba cada 0,5 s)...|Waiting for you to arm CAT with 8 in SAT RX (checked every 0.5 s)...|En attente que vous armiez CAT avec 8 dans SAT RX (vérifié toutes les 0,5 s)...|Warte, bis du CAT mit 8 in SAT RX armierst (Prüfung alle 0,5 s)...
La radio dejo de estar armada (¿pulsaste 8, EXIT o una tecla?). Vuelve a SAT RX y pulsa 8: se reanuda solo.|The radio is no longer armed (did you press 8, EXIT or a key?). Go back to SAT RX and press 8: it resumes by itself.|La radio n’est plus armée (avez-vous appuyé sur 8, EXIT ou une touche ?). Retournez dans SAT RX et appuyez sur 8 : cela reprend tout seul.|Das Funkgerät ist nicht mehr armiert (8, EXIT oder eine Taste gedrückt?). Gehe zurück zu SAT RX und drücke 8: Es setzt sich selbst fort.
Transmitir (PTT CAT)|Transmit (CAT PTT)|Émettre (PTT CAT)|Senden (CAT-PTT)
Soltar PTT|Release PTT|Relâcher le PTT|PTT loslassen
Transmitir CAT TX|Transmit CAT TX|Émettre CAT TX|CAT-TX senden
Soltar PTT CAT TX|Release CAT TX PTT|Relâcher le PTT CAT TX|CAT-TX-PTT loslassen
PTT CAT sin usar.|CAT PTT unused.|PTT CAT inutilisé.|CAT-PTT unbenutzt.
Relé: no configurado|Relay: not configured|Relais : non configuré|Relay: nicht konfiguriert
Relé: conectado|Relay: connected|Relais : connecté|Relay: verbunden
Relé: desconectado|Relay: disconnected|Relais : déconnecté|Relay: getrennt
Ranuras de firmware|Firmware slots|Emplacements de firmware|Firmware-Slots
Guarda varios firmwares F4HWN compatibles en la radio y elige uno al arrancar (manten MENU). La escritura solo afecta a la Flash externa; la radio sigue utilizable.|Store several compatible F4HWN firmwares on the radio and choose one at power-on (hold MENU). Writing only affects the external Flash; the radio remains usable.|Enregistrez plusieurs firmwares F4HWN compatibles dans la radio et choisissez-en un au démarrage (maintenez MENU). L’écriture n’affecte que la Flash externe ; la radio reste utilisable.|Speichere mehrere kompatible F4HWN-Firmwares im Funkgerät und wähle beim Start eine aus (MENU halten). Das Schreiben betrifft nur den externen Flash; das Funkgerät bleibt nutzbar.
Actualizar ranuras|Refresh slots|Actualiser les emplacements|Slots aktualisieren
Ranuras de firmware de la radio: Main y ranuras 1 a 4|Radio firmware slots: Main and slots 1 to 4|Emplacements de firmware de la radio : Main et emplacements 1 à 4|Firmware-Slots des Funkgeräts: Main und Slots 1 bis 4
#|#|N°|Nr.
Edicion|Edition|Édition|Ausgabe
Tamano (KiB)|Size (KiB)|Taille (Kio)|Größe (KiB)
Vacía|Empty|Vide|Leer
Error CRC|CRC error|Erreur CRC|CRC-Fehler
Error|Error|Erreur|Fehler
Sin consultar|Not queried|Non consulté|Nicht abgefragt
Instalar aqui|Install here|Installer ici|Hier installieren
Verificar CRC|Verify CRC|Vérifier le CRC|CRC prüfen
Vaciar|Empty slot|Vider|Leeren
Instalar en la ranura {0}|Install in slot {0}|Installer dans l’emplacement {0}|In Slot {0} installieren
Verificar CRC de la ranura {0}|Verify CRC of slot {0}|Vérifier le CRC de l’emplacement {0}|CRC von Slot {0} prüfen
Vaciar la ranura {0}|Empty slot {0}|Vider l’emplacement {0}|Slot {0} leeren
Firmware F4HWN compatible con multiboot|Multiboot-compatible F4HWN firmware|Firmware F4HWN compatible multiboot|Multiboot-kompatible F4HWN-Firmware
Selecciona un firmware|Select a firmware|Sélectionnez un firmware|Firmware auswählen
Sin firmwares compatibles en el catalogo|No compatible firmware in the catalog|Aucun firmware compatible dans le catalogue|Keine kompatible Firmware im Katalog
o cargar un archivo local|or load a local file|ou charger un fichier local|oder lokale Datei laden
Archivo de firmware (.bin)|Firmware file (.bin)|Fichier de firmware (.bin)|Firmware-Datei (.bin)
Elegir archivo|Choose file|Choisir un fichier|Datei wählen
Ningun archivo seleccionado|No file selected|Aucun fichier sélectionné|Keine Datei ausgewählt
Progreso de la ranura|Slot progress|Progression de l’emplacement|Slot-Fortschritt
Ningun firmware seleccionado.|No firmware selected.|Aucun firmware sélectionné.|Keine Firmware ausgewählt.
Firmware seleccionado: {0}. Aun no escrito en la radio.|Selected firmware: {0}. Not yet written to the radio.|Firmware sélectionné : {0}. Pas encore écrit dans la radio.|Ausgewählte Firmware: {0}. Noch nicht ins Funkgerät geschrieben.
Elige primero un firmware del catalogo o un archivo local.|First choose a firmware from the catalog or a local file.|Choisissez d’abord un firmware du catalogue ou un fichier local.|Wähle zuerst eine Firmware aus dem Katalog oder eine lokale Datei.
Borrando la ranura|Erasing the slot|Effacement de l’emplacement|Slot wird gelöscht
Escribiendo imagen externa|Writing external image|Écriture de l’image externe|Externes Abbild wird geschrieben
Verificando CRC en la radio|Verifying CRC on the radio|Vérification du CRC dans la radio|CRC wird im Funkgerät geprüft
Ranura {0} instalada y verificada (CRC {1}).|Slot {0} installed and verified (CRC {1}).|Emplacement {0} installé et vérifié (CRC {1}).|Slot {0} installiert und geprüft (CRC {1}).
Ranura {0} vaciada.|Slot {0} emptied.|Emplacement {0} vidé.|Slot {0} geleert.
Backup completo UV390/UV380|Full backup UV390/UV380|Sauvegarde complète UV390/UV380|Vollständiges Backup UV390/UV380
ZIP UV390/UV380|ZIP UV390/UV380|ZIP UV390/UV380|ZIP UV390/UV380
Exportar ZIP UV390/UV380|Export UV390/UV380 ZIP|Exporter le ZIP UV390/UV380|UV390/UV380-ZIP exportieren
Ayuda OpenGD77: backup completo UV390/UV380|OpenGD77 help: full UV390/UV380 backup|Aide OpenGD77 : sauvegarde complète UV390/UV380|OpenGD77-Hilfe: vollständiges UV390/UV380-Backup
Instala antes OpenGD77 con el CPS oficial: con firmware TYT de fabrica la calibracion no se puede leer por USB.|Install OpenGD77 first with the official CPS: with stock TYT firmware the calibration cannot be read over USB.|Installez d’abord OpenGD77 avec le CPS officiel : avec le firmware TYT d’origine, l’étalonnage n’est pas lisible par USB.|Installiere zuerst OpenGD77 mit der offiziellen CPS: mit der originalen TYT-Firmware ist die Kalibrierung per USB nicht lesbar.
Selecciona la familia STM32 y conecta la radio.|Select the STM32 family and connect the radio.|Sélectionnez la famille STM32 et connectez la radio.|STM32-Familie wählen und das Funkgerät verbinden.
Pulsa el boton de backup completo y espera a que terminen las seis fases.|Press the full backup button and wait for the six phases to finish.|Appuyez sur le bouton de sauvegarde complète et attendez la fin des six phases.|Die Schaltfläche für das vollständige Backup drücken und die sechs Phasen abwarten.
Descarga el ZIP con calibration-factory.bin, calibration-local.bin, spi-flash.bin, mcu-rom.bin y manifest.json.|Download the ZIP with calibration-factory.bin, calibration-local.bin, spi-flash.bin, mcu-rom.bin and manifest.json.|Téléchargez le ZIP avec calibration-factory.bin, calibration-local.bin, spi-flash.bin, mcu-rom.bin et manifest.json.|ZIP mit calibration-factory.bin, calibration-local.bin, spi-flash.bin, mcu-rom.bin und manifest.json herunterladen.
El firmware TYT STOCK no se puede respaldar desde el navegador: conserva el .bin oficial de TYT y su CPS. El flasheo sigue siendo externo (OpenGD77 CPS) en esta etapa; la escritura desde la web continua bloqueada.|Stock TYT firmware cannot be backed up from the browser: keep the official TYT .bin and its CPS. Flashing remains external (OpenGD77 CPS) at this stage; writing from the web stays blocked.|Le firmware TYT d’origine ne peut pas être sauvegardé depuis le navigateur : conservez le .bin officiel de TYT et son CPS. Le flashage reste externe (OpenGD77 CPS) à ce stade ; l’écriture depuis le web reste bloquée.|Die originale TYT-Firmware lässt sich im Browser nicht sichern: Behalte die offizielle TYT-.bin und deren CPS. Das Flashen bleibt in dieser Stufe extern (OpenGD77-CPS); das Schreiben aus dem Web bleibt gesperrt.
Aviso:|Warning:|Avertissement :|Warnung:
el proyecto OpenGD77 no confirma la imagen exacta de cada variante del UV390; la web usa la imagen estandar OpenMDUV380. Revisa primero la etiqueta 10W/PLUS.|the OpenGD77 project does not confirm the exact image for each UV390 variant; the web app uses the standard OpenMDUV380 image. Check the 10W/PLUS label first.|le projet OpenGD77 ne confirme pas l’image exacte de chaque variante de l’UV390 ; l’application utilise l’image standard OpenMDUV380. Vérifiez d’abord l’étiquette 10W/PLUS.|Das OpenGD77-Projekt bestätigt das genaue Image jeder UV390-Variante nicht; die Web-App nutzt das Standard-Image OpenMDUV380. Prüfe zuerst das 10W/PLUS-Etikett.
MD-UV390 (GPS): misma plataforma que MD-UV380; backup completo con OpenGD77 ya instalado.|MD-UV390 (GPS): same platform as MD-UV380; full backup with OpenGD77 already installed.|MD-UV390 (GPS) : même plateforme que le MD-UV380 ; sauvegarde complète avec OpenGD77 déjà installé.|MD-UV390 (GPS): gleiche Plattform wie MD-UV380; vollständiges Backup bei bereits installiertem OpenGD77.
GPS; misma plataforma que MD-UV380|GPS; same platform as MD-UV380|GPS ; même plateforme que le MD-UV380|GPS; gleiche Plattform wie MD-UV380
MD-UV390 (GPS) - imagen estandar OpenMDUV380, variante no confirmada: revisa antes la etiqueta 10W/PLUS|MD-UV390 (GPS) - standard OpenMDUV380 image, variant not confirmed: check the 10W/PLUS label first|MD-UV390 (GPS) - image standard OpenMDUV380, variante non confirmée : vérifiez d’abord l’étiquette 10W/PLUS|MD-UV390 (GPS) - Standard-Image OpenMDUV380, Variante nicht bestätigt: zuerst das 10W/PLUS-Etikett prüfen
Copia completa 1/6: calibracion local|Full backup 1/6: local calibration|Sauvegarde complète 1/6 : étalonnage local|Vollständiges Backup 1/6: lokale Kalibrierung
Copia completa 2/6: calibracion de fabrica|Full backup 2/6: factory calibration|Sauvegarde complète 2/6 : étalonnage d’usine|Vollständiges Backup 2/6: Werkskalibrierung
Copia completa 4/6: Flash SPI completa|Full backup 4/6: complete SPI flash|Sauvegarde complète 4/6 : Flash SPI complète|Vollständiges Backup 4/6: gesamter SPI-Flash
Copia completa 5/6: ROM MCU (OpenGD77 instalado)|Full backup 5/6: MCU ROM (installed OpenGD77)|Sauvegarde complète 5/6 : ROM MCU (OpenGD77 installé)|Vollständiges Backup 5/6: MCU-ROM (installiertes OpenGD77)
Copia completa 6/6: verificando calibracion de fabrica|Full backup 6/6: verifying factory calibration|Sauvegarde complète 6/6 : vérification de l’étalonnage d’usine|Vollständiges Backup 6/6: Werkskalibrierung wird geprüft
Copia completa 6/6: verificando calibracion local|Full backup 6/6: verifying local calibration|Sauvegarde complète 6/6 : vérification de l’étalonnage local|Vollständiges Backup 6/6: lokale Kalibrierung wird geprüft
RESPALDO COMPLETO STM32: calibracion de fabrica, calibracion local, Flash SPI y ROM MCU leidas; calibraciones verificadas con una segunda lectura. No incluye el firmware TYT de fabrica. La escritura desde esta web sigue bloqueada.|COMPLETE STM32 BACKUP: factory calibration, local calibration, SPI flash and MCU ROM read; calibrations verified with a second read. Does not include the stock TYT firmware. Writing from this web app remains blocked.|SAUVEGARDE COMPLÈTE STM32 : étalonnage d’usine, étalonnage local, Flash SPI et ROM MCU lus ; étalonnages vérifiés par une seconde lecture. N’inclut pas le firmware TYT d’origine. L’écriture depuis cette application reste bloquée.|VOLLSTÄNDIGES STM32-BACKUP: Werkskalibrierung, lokale Kalibrierung, SPI-Flash und MCU-ROM gelesen; Kalibrierungen durch zweites Lesen geprüft. Enthält nicht die originale TYT-Firmware. Schreiben aus dieser Web-App bleibt gesperrt.
RESPALDO PARCIAL: no se pudo leer la calibracion de fabrica (area 10). Con firmware TYT de fabrica no es posible; instala antes OpenGD77. No se leyo Flash SPI ni ROM MCU.|PARTIAL BACKUP: the factory calibration (area 10) could not be read. This is not possible with stock TYT firmware; install OpenGD77 first. SPI flash and MCU ROM were not read.|SAUVEGARDE PARTIELLE : l’étalonnage d’usine (zone 10) n’a pas pu être lu. C’est impossible avec le firmware TYT d’origine ; installez d’abord OpenGD77. Flash SPI et ROM MCU non lues.|TEILWEISES BACKUP: Die Werkskalibrierung (Bereich 10) konnte nicht gelesen werden. Mit der originalen TYT-Firmware ist das nicht möglich; installiere zuerst OpenGD77. SPI-Flash und MCU-ROM wurden nicht gelesen.
RESPALDO PARCIAL: alguna parte no se pudo leer o la segunda lectura de calibracion no coincide. No lo uses como copia completa.|PARTIAL BACKUP: some part could not be read or the second calibration read does not match. Do not use it as a complete copy.|SAUVEGARDE PARTIELLE : une partie n’a pas pu être lue ou la seconde lecture de l’étalonnage ne correspond pas. Ne l’utilisez pas comme copie complète.|TEILWEISES BACKUP: Ein Teil konnte nicht gelesen werden oder das zweite Lesen der Kalibrierung stimmt nicht überein. Nicht als vollständige Kopie verwenden.
CRC correcto en la ranura {0}: {1}|CRC correct in slot {0}: {1}|CRC correct dans l’emplacement {0} : {1}|CRC korrekt in Slot {0}: {1}
Error CRC en la ranura {0}.|CRC error in slot {0}.|Erreur CRC dans l’emplacement {0}.|CRC-Fehler in Slot {0}.
Para arrancar esta ranura: apaga la radio, enciendela manteniendo MENU, elige la ranura y confirma con M dos veces.|To boot this slot: turn the radio off, power it on holding MENU, choose the slot and confirm with M twice.|Pour démarrer cet emplacement : éteignez la radio, allumez-la en maintenant MENU, choisissez l’emplacement et confirmez avec M deux fois.|Zum Starten dieses Slots: Funkgerät ausschalten, mit gehaltener MENU-Taste einschalten, Slot wählen und zweimal mit M bestätigen.
Instalar firmware en la ranura|Install firmware in slot|Installer le firmware dans l’emplacement|Firmware in Slot installieren
Verificar CRC de la ranura|Verify slot CRC|Vérifier le CRC de l’emplacement|Slot-CRC prüfen
Vaciar ranura|Empty slot|Vider l’emplacement|Slot leeren
Preparar firmware del catalogo|Prepare catalog firmware|Préparer le firmware du catalogue|Katalog-Firmware vorbereiten
Se instalara {0} en la ranura {1}, actualmente vacia. Main y calibracion no se modifican. No apagues ni desconectes la radio.|{0} will be installed in slot {1}, currently empty. Main and calibration are not modified. Do not power off or disconnect the radio.|{0} sera installé dans l’emplacement {1}, actuellement vide. Main et l’étalonnage ne sont pas modifiés. Ne coupez pas et ne débranchez pas la radio.|{0} wird in Slot {1} installiert, derzeit leer. Main und Kalibrierung werden nicht verändert. Funkgerät nicht ausschalten oder trennen.
Se instalara {0} en la ranura {1}, que contiene {2}. Ese firmware se borrara. Main y calibracion no se modifican. No apagues ni desconectes la radio.|{0} will be installed in slot {1}, which contains {2}. That firmware will be erased. Main and calibration are not modified. Do not power off or disconnect the radio.|{0} sera installé dans l’emplacement {1}, qui contient {2}. Ce firmware sera effacé. Main et l’étalonnage ne sont pas modifiés. Ne coupez pas et ne débranchez pas la radio.|{0} wird in Slot {1} installiert, der {2} enthält. Diese Firmware wird gelöscht. Main und Kalibrierung werden nicht verändert. Funkgerät nicht ausschalten oder trennen.
Se reemplazara el firmware de la ranura {0} por {1}. No apagues ni desconectes.|The firmware in slot {0} will be replaced by {1}. Do not power off or disconnect.|Le firmware de l’emplacement {0} sera remplacé par {1}. Ne coupez pas et ne débranchez pas.|Die Firmware in Slot {0} wird durch {1} ersetzt. Nicht ausschalten oder trennen.
Se vaciara la ranura {0} ({1}). Se borra su firmware, no sus ajustes. Main no se modifica.|Slot {0} ({1}) will be emptied. Its firmware is erased, not its settings. Main is not modified.|L’emplacement {0} ({1}) sera vidé. Son firmware est effacé, pas ses réglages. Main n’est pas modifié.|Slot {0} ({1}) wird geleert. Seine Firmware wird gelöscht, nicht seine Einstellungen. Main wird nicht verändert.
Se borrara el firmware de la ranura {0}, NO sus ajustes.|The firmware in slot {0} will be erased, NOT its settings.|Le firmware de l’emplacement {0} sera effacé, PAS ses réglages.|Die Firmware in Slot {0} wird gelöscht, NICHT ihre Einstellungen.
`.trim().split("\n").map(line => line.split("|")));
  // Icom transverter firmware page (icom.html, icom-ui.js).
  entries.push(...`
Icom transversores|Icom transverters|Transverters Icom|Icom-Transverter
SIN PROBAR|UNTESTED|NON TESTÉ|UNGETESTET
Prepara el firmware personalizado IC-705 / IC-9700 en tu navegador.|Prepare the IC-705 / IC-9700 custom firmware in your browser.|Préparez le firmware personnalisé IC-705 / IC-9700 dans votre navigateur.|Bereite die Custom-Firmware für IC-705 / IC-9700 in deinem Browser vor.
Abrir la pagina Icom|Open the Icom page|Ouvrir la page Icom|Icom-Seite öffnen
ICOM IC-705 / IC-9700 - SIN PROBAR|ICOM IC-705 / IC-9700 - UNTESTED|ICOM IC-705 / IC-9700 - NON TESTÉ|ICOM IC-705 / IC-9700 - UNGETESTET
Firmware personalizado Icom para transversores|Icom custom firmware for transverters|Firmware personnalisé Icom pour transverters|Icom-Custom-Firmware für Transverter
Prepara en tu navegador el firmware de Dawid SQ6EMM para el Icom IC-705 y el IC-9700. Tu archivo oficial se lee en este equipo y no se envia a ningun servidor.|Prepare Dawid SQ6EMM's firmware for the Icom IC-705 and IC-9700 in your browser. Your official file is read on this computer and is not sent to any server.|Préparez dans votre navigateur le firmware de Dawid SQ6EMM pour l’Icom IC-705 et l’IC-9700. Votre fichier officiel est lu sur cet ordinateur et n’est envoyé à aucun serveur.|Bereite im Browser die Firmware von Dawid SQ6EMM für das Icom IC-705 und das IC-9700 vor. Deine offizielle Datei wird auf diesem Rechner gelesen und an keinen Server gesendet.
Leer la guia del firmware Icom|Read the Icom firmware guide|Lire le guide du firmware Icom|Icom-Firmware-Anleitung lesen
Aviso importante|Important notice|Avis important|Wichtiger Hinweis
Es firmware no oficial: no es de Icom ni esta respaldado por Icom. Puede dejar la radio inservible y anular la garantia.|This is unofficial firmware: it is not from Icom and is not endorsed by Icom. It can brick the radio and void the warranty.|C’est un firmware non officiel : il ne vient pas d’Icom et n’est pas soutenu par Icom. Il peut rendre la radio inutilisable et annuler la garantie.|Dies ist inoffizielle Firmware: Sie stammt nicht von Icom und wird von Icom nicht unterstützt. Sie kann das Funkgerät unbrauchbar machen und die Garantie erlöschen lassen.
Transmite solo en las frecuencias y con las potencias que tu licencia permita.|Transmit only on the frequencies and at the powers your licence allows.|Émettez uniquement sur les fréquences et avec les puissances que votre licence autorise.|Sende nur auf den Frequenzen und mit den Leistungen, die deine Lizenz erlaubt.
Comprueba el retardo de TX y la potencia de cada posicion de transversor con una carga ficticia antes de conectar un transversor o una antena.|Check the TX delay and power of each transverter slot with a dummy load before connecting a transverter or an antenna.|Vérifiez le délai TX et la puissance de chaque emplacement de transverter avec une charge fictive avant de connecter un transverter ou une antenne.|Prüfe Sendeverzögerung und Leistung jedes Transverter-Platzes mit einer Kunstlast, bevor du einen Transverter oder eine Antenne anschließt.
Solo se aceptan archivos oficiales de Icom sin modificar. Bricohams no ha probado este firmware en una radio.|Only unmodified official Icom files are accepted. Bricohams has not tested this firmware on a radio.|Seuls les fichiers officiels Icom non modifiés sont acceptés. Bricohams n’a pas testé ce firmware sur une radio.|Es werden nur unveränderte offizielle Icom-Dateien akzeptiert. Bricohams hat diese Firmware nicht auf einem Funkgerät getestet.
1. Archivos admitidos|1. Supported files|1. Fichiers pris en charge|1. Unterstützte Dateien
Estas son las versiones oficiales que el parcheador reconoce. El MD5 del resultado debe coincidir con el de la ultima columna.|These are the official versions the patcher recognises. The MD5 of the result must match the one in the last column.|Voici les versions officielles que le patcheur reconnaît. Le MD5 du résultat doit correspondre à celui de la dernière colonne.|Dies sind die offiziellen Versionen, die der Patcher erkennt. Der MD5 des Ergebnisses muss dem der letzten Spalte entsprechen.
Archivo oficial|Official file|Fichier officiel|Offizielle Datei
MD5 de entrada|Input MD5|MD5 d’entrée|Eingabe-MD5
Release|Release|Release|Release
MD5 de salida|Output MD5|MD5 de sortie|Ausgabe-MD5
2. Preparar el firmware|2. Prepare the firmware|2. Préparer le firmware|2. Firmware vorbereiten
Arrastra aqui el archivo oficial .dat o pulsa para elegirlo|Drop the official .dat file here or press to choose it|Glissez ici le fichier .dat officiel ou appuyez pour le choisir|Ziehe die offizielle .dat-Datei hierher oder drücke zum Auswählen
Archivo oficial de Icom (.dat)|Official Icom file (.dat)|Fichier Icom officiel (.dat)|Offizielle Icom-Datei (.dat)
He leido el aviso: es firmware no oficial y asumo el riesgo.|I have read the notice: this is unofficial firmware and I accept the risk.|J’ai lu l’avis : c’est un firmware non officiel et j’assume le risque.|Ich habe den Hinweis gelesen: Es ist inoffizielle Firmware und ich übernehme das Risiko.
Preparar el firmware|Prepare the firmware|Préparer le firmware|Firmware vorbereiten
Descargar el firmware|Download the firmware|Télécharger le firmware|Firmware herunterladen
Progreso de la preparacion|Preparation progress|Progression de la préparation|Fortschritt der Vorbereitung
Elige el archivo oficial .dat de tu radio.|Choose the official .dat file for your radio.|Choisissez le fichier .dat officiel de votre radio.|Wähle die offizielle .dat-Datei deines Funkgeräts.
3. Instalar en la radio|3. Install on the radio|3. Installer sur la radio|3. Auf dem Funkgerät installieren
Copia el archivo descargado a la tarjeta SD siguiendo el procedimiento de actualizacion de firmware del manual de Icom.|Copy the downloaded file to the SD card following the firmware update procedure in the Icom manual.|Copiez le fichier téléchargé sur la carte SD en suivant la procédure de mise à jour du firmware du manuel Icom.|Kopiere die heruntergeladene Datei gemäß dem Firmware-Updateverfahren im Icom-Handbuch auf die SD-Karte.
Actualiza la radio con ese procedimiento y no cortes la alimentacion hasta que termine.|Update the radio with that procedure and do not cut the power until it finishes.|Mettez la radio à jour avec cette procédure et ne coupez pas l’alimentation avant la fin.|Aktualisiere das Funkgerät mit diesem Verfahren und trenne die Stromversorgung nicht, bis es fertig ist.
Comprueba la pantalla de arranque y el menu de transversores.|Check the opening screen and the transverter menu.|Vérifiez l’écran de démarrage et le menu des transverters.|Prüfe den Startbildschirm und das Transverter-Menü.
La radio no se programa por USB ni por Web Serial: la instalacion es siempre la actualizacion normal de Icom por tarjeta SD.|The radio is not programmed over USB or Web Serial: installation is always Icom's normal SD card update.|La radio n’est pas programmée par USB ni par Web Serial : l’installation est toujours la mise à jour normale d’Icom par carte SD.|Das Funkgerät wird nicht über USB oder Web Serial programmiert: Die Installation ist immer das normale Icom-Update per SD-Karte.
Volver atras (bootloader A/B)|Going back (A/B bootloader)|Revenir en arrière (bootloader A/B)|Zurück zur vorherigen Firmware (A/B-Bootloader)
IC-9700: manten pulsado POWER mientras conectas la alimentacion de DC, unos 5 s.|IC-9700: hold POWER while connecting the DC supply, about 5 s.|IC-9700 : maintenez POWER enfoncé pendant que vous branchez l’alimentation DC, environ 5 s.|IC-9700: POWER gedrückt halten, während die DC-Versorgung angeschlossen wird, etwa 5 s.
IC-705: manten pulsado POWER al encender hasta que el LED parpadee, unos 3 s.|IC-705: hold POWER at power-on until the LED blinks, about 3 s.|IC-705 : maintenez POWER enfoncé à la mise sous tension jusqu’à ce que la LED clignote, environ 3 s.|IC-705: POWER beim Einschalten gedrückt halten, bis die LED blinkt, etwa 3 s.
4. Que incluye|4. What is included|4. Contenu|4. Was enthalten ist
8 transversores (TRV1 a TRV8) con la frecuencia RF real en pantalla y por CI-V hasta 122 GHz.|8 transverters (TRV1 to TRV8) with the real RF frequency on the display and over CI-V up to 122 GHz.|8 transverters (TRV1 à TRV8) avec la fréquence RF réelle à l’écran et en CI-V jusqu’à 122 GHz.|8 Transverter (TRV1 bis TRV8) mit der echten HF-Frequenz im Display und über CI-V bis 122 GHz.
Por transversor: potencia maxima de TX, retardo de TX y, en el IC-9700, inhibicion de PTT.|Per transverter: maximum TX power, TX delay and, on the IC-9700, PTT inhibit.|Par transverter : puissance TX maximale, délai TX et, sur l’IC-9700, inhibition du PTT.|Pro Transverter: maximale Sendeleistung, Sendeverzögerung und, beim IC-9700, PTT-Sperre.
Escala del espectro de 10, 6, 3 o 1 dB por division.|Spectrum scale of 10, 6, 3 or 1 dB per division.|Échelle du spectre de 10, 6, 3 ou 1 dB par division.|Spektrumskala mit 10, 6, 3 oder 1 dB pro Teilung.
IC-705: rangos de TX ampliados. Transmite solo donde tu licencia lo permita.|IC-705: extended TX ranges. Transmit only where your licence allows it.|IC-705 : plages TX étendues. Émettez uniquement là où votre licence le permet.|IC-705: erweiterte Sendebereiche. Sende nur dort, wo deine Lizenz es erlaubt.
Bootloader A/B con retroceso al firmware anterior.|A/B bootloader with fallback to the previous firmware.|Bootloader A/B avec repli sur le firmware précédent.|A/B-Bootloader mit Rückfall auf die vorherige Firmware.
Autoria y licencia|Authorship and licence|Auteur et licence|Urheberschaft und Lizenz
Basado en icom-custom-firmware de Dawid SQ6EMM (MIT)|Based on icom-custom-firmware by Dawid SQ6EMM (MIT)|Basé sur icom-custom-firmware de Dawid SQ6EMM (MIT)|Basiert auf icom-custom-firmware von Dawid SQ6EMM (MIT)
Repositorio del proyecto|Project repository|Dépôt du projet|Projekt-Repository
Pagina web del parcheador|Patcher web page|Page web du patcheur|Webseite des Patchers
Hilo del foro|Forum thread|Fil du forum|Forenthread
Activa JavaScript para usar la pagina de firmware Icom.|Enable JavaScript to use the Icom firmware page.|Activez JavaScript pour utiliser la page du firmware Icom.|Aktiviere JavaScript, um die Icom-Firmware-Seite zu verwenden.
Comprobando el MD5 de entrada|Checking the input MD5|Vérification du MD5 d’entrée|Eingabe-MD5 wird geprüft
Decodificando el contenedor|Decoding the container|Décodage du conteneur|Container wird dekodiert
Aplicando el parche|Applying the patch|Application du correctif|Patch wird angewendet
Comprimiendo la imagen (LZSS)|Compressing the image (LZSS)|Compression de l’image (LZSS)|Image wird komprimiert (LZSS)
Sellando el contenedor y verificando el MD5|Sealing the container and verifying the MD5|Scellage du conteneur et vérification du MD5|Container wird versiegelt und MD5 geprüft
Listo|Done|Terminé|Fertig
El archivo no es el archivo oficial para el que se creo este parche.|The file is not the official file this patch was made for.|Le fichier n’est pas le fichier officiel pour lequel ce correctif a été créé.|Die Datei ist nicht die offizielle Datei, für die dieser Patch erstellt wurde.
El resultado NO es identico a la build probada, por eso no se ofrece. No se guardo nada.|The result is NOT identical to the tested build, so it is not offered. Nothing was saved.|Le résultat n’est PAS identique à la build testée, il n’est donc pas proposé. Rien n’a été enregistré.|Das Ergebnis ist NICHT identisch mit dem getesteten Build und wird deshalb nicht angeboten. Es wurde nichts gespeichert.
El firmware decodificado no coincide con la imagen oficial esperada.|The decoded firmware does not match the expected official image.|Le firmware décodé ne correspond pas à l’image officielle attendue.|Die dekodierte Firmware entspricht nicht dem erwarteten offiziellen Image.
Al aplicar el parche no se obtuvo la imagen esperada.|Applying the patch did not give the expected image.|L’application du correctif n’a pas donné l’image attendue.|Das Anwenden des Patches ergab nicht das erwartete Image.
No se pudo cargar el archivo de parche.|The patch file could not be loaded.|Le fichier de correctif n’a pas pu être chargé.|Die Patch-Datei konnte nicht geladen werden.
El archivo de parche no coincide con el indice de versiones.|The patch file does not match the version index.|Le fichier de correctif ne correspond pas à l’index des versions.|Die Patch-Datei stimmt nicht mit dem Versionsindex überein.
El proceso de trabajo fallo al iniciarse.|The worker process failed to start.|Le processus de travail n’a pas pu démarrer.|Der Arbeitsprozess konnte nicht gestartet werden.
La preparacion fallo y no hay nada que descargar.|The preparation failed and there is nothing to download.|La préparation a échoué et il n’y a rien à télécharger.|Die Vorbereitung ist fehlgeschlagen und es gibt nichts herunterzuladen.
No se pudo leer el archivo.|The file could not be read.|Le fichier n’a pas pu être lu.|Die Datei konnte nicht gelesen werden.
El archivo es demasiado grande para ser un firmware de Icom.|The file is too large to be an Icom firmware.|Le fichier est trop volumineux pour être un firmware Icom.|Die Datei ist zu groß für eine Icom-Firmware.
Calculando el MD5 del archivo...|Computing the MD5 of the file...|Calcul du MD5 du fichier...|MD5 der Datei wird berechnet...
Archivo no admitido: su MD5 no coincide con ninguna version oficial de la tabla. Usa el .dat original de Icom, tal como se descargo y descomprimio.|Unsupported file: its MD5 does not match any official version in the table. Use the original Icom .dat exactly as downloaded and unzipped.|Fichier non pris en charge : son MD5 ne correspond à aucune version officielle du tableau. Utilisez le .dat d’origine d’Icom, tel que téléchargé et décompressé.|Nicht unterstützte Datei: Ihr MD5 entspricht keiner offiziellen Version der Tabelle. Verwende die originale Icom-.dat so, wie sie heruntergeladen und entpackt wurde.
No se pudo comprobar el archivo porque la lista de versiones admitidas no esta disponible.|The file could not be checked because the list of supported versions is not available.|Le fichier n’a pas pu être vérifié car la liste des versions prises en charge n’est pas disponible.|Die Datei konnte nicht geprüft werden, weil die Liste der unterstützten Versionen nicht verfügbar ist.
Archivo reconocido: {0}. Marca el aviso y pulsa Preparar el firmware.|Recognised file: {0}. Tick the notice and press Prepare the firmware.|Fichier reconnu : {0}. Cochez l’avis et appuyez sur Préparer le firmware.|Datei erkannt: {0}. Hake den Hinweis an und drücke Firmware vorbereiten.
Archivo: {0} - MD5: {1}|File: {0} - MD5: {1}|Fichier : {0} - MD5 : {1}|Datei: {0} - MD5: {1}
Detalles tecnicos: {0}|Technical details: {0}|Détails techniques : {0}|Technische Details: {0}
Firmware listo ({0}): el MD5 coincide con la build probada. Pulsa Descargar el firmware.|Firmware ready ({0}): the MD5 matches the tested build. Press Download the firmware.|Firmware prêt ({0}) : le MD5 correspond à la build testée. Appuyez sur Télécharger le firmware.|Firmware bereit ({0}): Der MD5 entspricht dem getesteten Build. Drücke Firmware herunterladen.
No se pudo cargar la lista de versiones admitidas: {0}|The list of supported versions could not be loaded: {0}|La liste des versions prises en charge n’a pas pu être chargée : {0}|Die Liste der unterstützten Versionen konnte nicht geladen werden: {0}
`.trim().split("\n").map(line => line.split("|")));
  // Prebuilt repeater templates per radio and country.
  entries.push(...`
Plantillas de repetidores|Repeater templates|Modèles de relais|Relais-Vorlagen
Archivos ya preparados para cada radio. Los repetidores se graban solo RX. Los paises marcados como pendiente de fuente no tienen datos y no se pueden descargar.|Ready-made files for each radio. Repeaters are stored RX-only. Countries marked as pending source have no data and cannot be downloaded.|Fichiers prêts pour chaque radio. Les relais sont enregistrés en RX seul. Les pays marqués « pendiente de fuente » n’ont pas de données et ne peuvent pas être téléchargés.|Fertige Dateien für jedes Funkgerät. Relais werden nur RX gespeichert. Als „pendiente de fuente“ markierte Länder haben keine Daten und können nicht heruntergeladen werden.
Radio|Radio|Radio|Funkgerät
Pais o zona|Country or zone|Pays ou zone|Land oder Zone
Descargar|Download|Télécharger|Herunterladen
Aplicar|Apply|Appliquer|Anwenden
Europa|Europe|Europe|Europa
America|Americas|Amériques|Amerika
pendiente de fuente|pending source|source en attente|Quelle ausstehend
Satelites|Satellites|Satellites|Satelliten
Busca un pase, siguelo y prepara tu radio. Los calculos se hacen en este navegador.|Find a pass, follow it and prepare your radio. Calculations run in this browser.|Trouvez un passage, suivez-le et préparez votre radio. Les calculs se font dans ce navigateur.|Finde einen Überflug, verfolge ihn und bereite dein Funkgerät vor. Die Berechnungen laufen in diesem Browser.
Ubicacion de la estacion|Station location|Position de la station|Standort der Station
Altura (m)|Height (m)|Altitude (m)|Höhe (m)
Locator Maidenhead|Maidenhead locator|Locator Maidenhead|Maidenhead-Locator
Usar mi ubicacion|Use my location|Utiliser ma position|Meinen Standort verwenden
Calcular pases|Calculate passes|Calculer les passages|Überflüge berechnen
Recordar en este navegador|Remember in this browser|Mémoriser dans ce navigateur|In diesem Browser merken
La posicion se usa solo en este navegador para calcular los pases y no se envia a ningun servidor.|The position is used only in this browser to calculate passes and is not sent to any server.|La position n’est utilisée que dans ce navigateur pour calculer les passages et n’est envoyée à aucun serveur.|Der Standort wird nur in diesem Browser zur Überflugberechnung verwendet und an keinen Server gesendet.
Datos orbitales|Orbital data|Données orbitales|Bahndaten
Buscar por nombre o NORAD|Search by name or NORAD|Rechercher par nom ou NORAD|Nach Name oder NORAD suchen
Pases|Passes|Passages|Überflüge
Vista|View|Vue|Ansicht
Radar|Radar|Radar|Radar
Mapa|Map|Carte|Karte
Vista del pase|Pass view|Vue du passage|Überflugansicht
Radar del pase|Pass radar|Radar du passage|Überflug-Radar
Mapa del pase|Pass map|Carte du passage|Überflug-Karte
Mapa base no disponible: se muestran solo la cuadricula y la trayectoria.|Base map unavailable: only the grid and the ground track are shown.|Fond de carte indisponible : seuls la grille et la trace au sol sont affichées.|Basiskarte nicht verfügbar: Es werden nur Gitter und Bodenspur angezeigt.
Datos del pase|Pass data|Données du passage|Überflugdaten
Selecciona un pase de la lista.|Select a pass from the list.|Sélectionnez un passage dans la liste.|Wähle einen Überflug aus der Liste.
Posicion actual|Current position|Position actuelle|Aktuelle Position
Azimut|Azimuth|Azimut|Azimut
Elevación|Elevation|Élévation|Elevation
Distancia|Distance|Distance|Entfernung
Frecuencias|Frequencies|Fréquences|Frequenzen
Frecuencias no disponibles en la lista|Frequencies not available in the list|Fréquences non disponibles dans la liste|Frequenzen in der Liste nicht verfügbar
Seguir con CAT en Quansheng|Follow with CAT on Quansheng|Suivre avec CAT sur Quansheng|Mit CAT am Quansheng verfolgen
Preparar memorias en OpenGD77|Prepare memories in OpenGD77|Préparer les mémoires dans OpenGD77|Speicher in OpenGD77 vorbereiten
Exportar estos pases (.ics)|Export these passes (.ics)|Exporter ces passages (.ics)|Diese Überflüge exportieren (.ics)
Estas acciones solo abren herramientas o descargan un archivo: no transmiten ni escriben en la radio.|These actions only open tools or download a file: they do not transmit or write to the radio.|Ces actions ouvrent seulement des outils ou téléchargent un fichier : elles n’émettent pas et n’écrivent pas dans la radio.|Diese Aktionen öffnen nur Werkzeuge oder laden eine Datei herunter: Sie senden nicht und schreiben nichts ins Funkgerät.
Ubicacion no valida: latitud de -90 a 90, longitud de -180 a 180 y altura de -500 a 9000 m.|Invalid location: latitude -90 to 90, longitude -180 to 180 and height -500 to 9000 m.|Position non valide : latitude de −90 à 90, longitude de −180 à 180 et altitude de −500 à 9000 m.|Ungültiger Standort: Breitengrad −90 bis 90, Längengrad −180 bis 180 und Höhe −500 bis 9000 m.
Ubicacion aplicada.|Location applied.|Position appliquée.|Standort übernommen.
Este navegador no ofrece geolocalizacion. Introduce latitud y longitud o tu locator.|This browser does not offer geolocation. Enter latitude and longitude or your locator.|Ce navigateur n’offre pas la géolocalisation. Saisissez la latitude et la longitude ou votre locator.|Dieser Browser bietet keine Standortbestimmung. Gib Breiten- und Längengrad oder deinen Locator ein.
Obteniendo ubicacion...|Getting location...|Obtention de la position...|Standort wird ermittelt...
Permiso de ubicacion denegado. Introduce latitud y longitud o tu locator.|Location permission denied. Enter latitude and longitude or your locator.|Autorisation de localisation refusée. Saisissez la latitude et la longitude ou votre locator.|Standortberechtigung verweigert. Gib Breiten- und Längengrad oder deinen Locator ein.
Se agoto el tiempo al obtener la ubicacion. Vuelve a intentarlo o introducela a mano.|Timed out while getting the location. Try again or enter it manually.|Délai dépassé lors de l’obtention de la position. Réessayez ou saisissez-la manuellement.|Zeitüberschreitung bei der Standortermittlung. Versuche es erneut oder gib ihn manuell ein.
Ubicacion no disponible en este dispositivo. Introduce latitud y longitud o tu locator.|Location unavailable on this device. Enter latitude and longitude or your locator.|Position indisponible sur cet appareil. Saisissez la latitude et la longitude ou votre locator.|Standort auf diesem Gerät nicht verfügbar. Gib Breiten- und Längengrad oder deinen Locator ein.
Indica tu ubicacion para calcular los pases.|Enter your location to calculate passes.|Indiquez votre position pour calculer les passages.|Gib deinen Standort an, um die Überflüge zu berechnen.
No hay satelites con datos orbitales vigentes.|No satellites with current orbital data.|Aucun satellite avec des données orbitales à jour.|Keine Satelliten mit aktuellen Bahndaten.
No hay pases con estos filtros.|No passes with these filters.|Aucun passage avec ces filtres.|Keine Überflüge mit diesen Filtern.
Se muestran los primeros 150 pases.|Showing the first 150 passes.|Affichage des 150 premiers passages.|Die ersten 150 Überflüge werden angezeigt.
No hay pases que exportar.|There are no passes to export.|Aucun passage à exporter.|Keine Überflüge zum Exportieren.
Archivo .ics generado.|.ics file generated.|Fichier .ics généré.|.ics-Datei erstellt.
No se pudo cargar la lista de satelites ni la copia incluida. Comprueba la conexion y recarga la pagina.|Could not load the satellite list or the bundled copy. Check your connection and reload the page.|Impossible de charger la liste des satellites ni la copie incluse. Vérifiez la connexion et rechargez la page.|Satellitenliste und mitgelieferte Kopie konnten nicht geladen werden. Prüfe die Verbindung und lade die Seite neu.
Datos orbitales caducados: actualiza la lista|Orbital data expired: update the list|Données orbitales périmées : mettez à jour la liste|Bahndaten veraltet: Liste aktualisieren
Lista de satelites del {0}|Satellite list from {0}|Liste des satellites du {0}|Satellitenliste vom {0}
Datos orbitales no validos: {0}|Invalid orbital data: {0}|Données orbitales non valides : {0}|Ungültige Bahndaten: {0}
Estacion y datos orbitales|Station and orbital data|Station et données orbitales|Station und Bahndaten
Falta la ubicacion|Location missing|Position manquante|Standort fehlt
Antiguedad: {0}|Age: {0}|Ancienneté : {0}|Alter: {0}
Lista diaria de satelites|Daily satellite list|Liste quotidienne des satellites|Tägliche Satellitenliste
Copia incluida con la aplicacion|Copy bundled with the application|Copie incluse avec l’application|Mit der Anwendung mitgelieferte Kopie
Licencia|License|Licence|Lizenz
Proximo|Upcoming|À venir|Bevorstehend
En curso|In progress|En cours|Läuft
Terminado|Finished|Terminé|Beendet
AOS en|AOS in|AOS dans|AOS in
En curso, LOS en|In progress, LOS in|En cours, LOS dans|Läuft, LOS in
Elev. max.|Max elev.|Élév. max.|Max. Elev.
Elevacion maxima|Maximum elevation|Élévation maximale|Maximale Elevation
RX / bajada|RX / downlink|RX / descente|RX / Downlink
TX / subida|TX / uplink|TX / montée|TX / Uplink
Sin bajada|No downlink|Pas de descente|Kein Downlink
Sin subida|No uplink|Pas de montée|Kein Uplink
Doppler calculado: {0} MHz (sin control de radio)|Calculated Doppler: {0} MHz (no radio control)|Doppler calculé : {0} MHz (sans contrôle de la radio)|Berechneter Doppler: {0} MHz (ohne Funkgerätesteuerung)
/ Herramientas|/ Tools|/ Outils|/ Werkzeuge
Herramientas de radio|Radio tools|Outils radio|Funkwerkzeuge
Calculadoras de radioaficionado. Los calculos se hacen en este navegador.|Amateur radio calculators. Calculations run in this browser.|Calculateurs pour radioamateurs. Les calculs se font dans ce navigateur.|Rechner für den Amateurfunk. Die Berechnungen laufen in diesem Browser.
Calcular|Calculate|Calculer|Berechnen
De coordenadas a locator|From coordinates to locator|Des coordonnées au locator|Von Koordinaten zum Locator
Calcular locator|Calculate locator|Calculer le locator|Locator berechnen
Locator de 6 caracteres|6-character locator|Locator à 6 caractères|Locator mit 6 Zeichen
Locator de 8 caracteres|8-character locator|Locator à 8 caractères|Locator mit 8 Zeichen
De locator a coordenadas|From locator to coordinates|Du locator aux coordonnées|Vom Locator zu Koordinaten
Calcular coordenadas|Calculate coordinates|Calculer les coordonnées|Koordinaten berechnen
Distancia y rumbo|Distance and bearing|Distance et cap|Entfernung und Peilung
Mi locator|My locator|Mon locator|Mein Locator
Locator de la otra estacion|Other station’s locator|Locator de l’autre station|Locator der Gegenstation
Calcular distancia|Calculate distance|Calculer la distance|Entfernung berechnen
Apuntar parábola (QO-100 / geoestacionario)|Dish pointing (QO-100 / geostationary)|Pointage de la parabole (QO-100 / géostationnaire)|Schüssel ausrichten (QO-100 / geostationär)
Azimut, elevación y giro del LNB para un satélite geoestacionario. QO-100: 25,9° E (AMSAT-DL, posición orbital).|Azimuth, elevation and LNB skew for a geostationary satellite. QO-100: 25.9° E (AMSAT-DL, orbital position).|Azimut, élévation et rotation du LNB pour un satellite géostationnaire. QO-100 : 25,9° E (AMSAT-DL, position orbitale).|Azimut, Elevation und LNB-Drehung für einen geostationären Satelliten. QO-100: 25,9° E (AMSAT-DL, Orbitposition).
Longitud del satélite (° E, negativo = W)|Satellite longitude (° E, negative = W)|Longitude du satellite (° E, négatif = O)|Satellitenlänge (° O, negativ = W)
Locator Maidenhead (opcional)|Maidenhead locator (optional)|Locator Maidenhead (facultatif)|Maidenhead-Locator (optional)
Calcular apuntado|Calculate pointing|Calculer le pointage|Ausrichtung berechnen
Azimut (norte verdadero)|Azimuth (true north)|Azimut (nord vrai)|Azimut (rechtweisend Nord)
Giro del LNB (skew)|LNB skew|Rotation du LNB (skew)|LNB-Drehung (Skew)
Valor de partida: ajusta el giro fino buscando la máxima S/N de la baliza|Starting value: fine-tune the skew for maximum beacon S/N|Valeur de départ : affinez la rotation pour le meilleur S/B de la balise|Startwert: Drehung fein auf maximales S/N der Bake einstellen
Nota|Note|Note|Hinweis
No visible: el satélite está bajo el horizonte desde tu posición.|Not visible: the satellite is below the horizon from your position.|Non visible : le satellite est sous l’horizon depuis votre position.|Nicht sichtbar: Der Satellit steht von deiner Position aus unter dem Horizont.
Posición no válida: latitud -90..90, longitud -180..180.|Invalid position: latitude -90..90, longitude -180..180.|Position non valide : latitude -90..90, longitude -180..180.|Ungültige Position: Breite -90..90, Länge -180..180.
Longitud del satélite no válida (-180 a 180).|Invalid satellite longitude (-180 to 180).|Longitude du satellite non valide (-180 à 180).|Ungültige Satellitenlänge (-180 bis 180).
{0}: gira el LNB {1}° en sentido horario visto desde detrás de la parábola|{0}: turn the LNB {1}° clockwise as seen from behind the dish|{0} : tournez le LNB de {1}° dans le sens horaire vu de derrière la parabole|{0}: LNB um {1}° im Uhrzeigersinn drehen, von hinten auf die Schüssel gesehen
{0}: gira el LNB {1}° en sentido antihorario visto desde detrás de la parábola|{0}: turn the LNB {1}° anticlockwise as seen from behind the dish|{0} : tournez le LNB de {1}° dans le sens antihoraire vu de derrière la parabole|{0}: LNB um {1}° gegen den Uhrzeigersinn drehen, von hinten auf die Schüssel gesehen
Camino corto|Short path|Chemin court|Kurzer Weg
Camino largo|Long path|Chemin long|Langer Weg
Rumbo|Bearing|Cap|Peilung
Rumbo inverso|Reverse bearing|Cap inverse|Gegenpeilung
ROE (relacion de ondas estacionarias)|SWR (standing wave ratio)|ROS (rapport d’ondes stationnaires)|SWR (Stehwellenverhältnis)
ROE|SWR|ROS|SWR
Perdida de retorno|Return loss|Perte de retour|Rückflussdämpfung
Perdida por desadaptacion|Mismatch loss|Perte par désadaptation|Fehlanpassungsdämpfung
Potencia reflejada|Reflected power|Puissance réfléchie|Reflektierte Leistung
Desde potencia directa y reflejada|From forward and reflected power|À partir de la puissance directe et réfléchie|Aus Vorwärts- und Rückwärtsleistung
Potencia directa (W)|Forward power (W)|Puissance directe (W)|Vorwärtsleistung (W)
Potencia reflejada (W)|Reflected power (W)|Puissance réfléchie (W)|Rückwärtsleistung (W)
Calcular ROE|Calculate SWR|Calculer le ROS|SWR berechnen
Desde el valor de ROE|From the SWR value|À partir de la valeur du ROS|Aus dem SWR-Wert
ROE (1 o mas)|SWR (1 or more)|ROS (1 ou plus)|SWR (1 oder mehr)
Calcular desde ROE|Calculate from SWR|Calculer à partir du ROS|Aus SWR berechnen
Perdida en el cable|Cable loss|Perte dans le câble|Kabeldämpfung
Cable|Cable|Câble|Kabel
Otro (dB/100 m)|Other (dB/100 m)|Autre (dB/100 m)|Andere (dB/100 m)
Atenuacion (dB/100 m)|Attenuation (dB/100 m)|Atténuation (dB/100 m)|Dämpfung (dB/100 m)
Frecuencia (MHz)|Frequency (MHz)|Fréquence (MHz)|Frequenz (MHz)
Longitud (m)|Length (m)|Longueur (m)|Länge (m)
Potencia (W)|Power (W)|Puissance (W)|Leistung (W)
Calcular perdida|Calculate loss|Calculer la perte|Dämpfung berechnen
Atenuacion|Attenuation|Atténuation|Dämpfung
Potencia en la antena|Power at the antenna|Puissance à l’antenne|Leistung an der Antenne
Eficiencia|Efficiency|Rendement|Wirkungsgrad
Valores tipicos de catalogo; consulta el fabricante.|Typical catalogue values; check with the manufacturer.|Valeurs typiques du catalogue ; consultez le fabricant.|Typische Katalogwerte; frage den Hersteller.
Conversion de unidades|Unit conversion|Conversion d’unités|Einheitenumrechnung
Unidad|Unit|Unité|Einheit
Convertir|Convert|Convertir|Umrechnen
Vatios|Watts|Watts|Watt
PRA (ERP) y PIRE (EIRP)|ERP and EIRP|PAR (ERP) et PIRE (EIRP)|ERP und EIRP
Potencia del equipo (W)|Transmitter power (W)|Puissance de l’émetteur (W)|Senderleistung (W)
Perdida del cable (dB)|Cable loss (dB)|Perte du câble (dB)|Kabeldämpfung (dB)
Ganancia de antena (dBd)|Antenna gain (dBd)|Gain d’antenne (dBd)|Antennengewinn (dBd)
Calcular PRA|Calculate ERP|Calculer la PAR|ERP berechnen
PRA (ERP)|ERP|PAR (ERP)|ERP
PIRE (EIRP)|EIRP|PIRE (EIRP)|EIRP
Antena|Antenna|Antenne|Antenne
Calcular longitudes|Calculate lengths|Calculer les longueurs|Längen berechnen
Factor de velocidad (0,5 a 1)|Velocity factor (0.5 to 1)|Facteur de vitesse (0,5 à 1)|Verkürzungsfaktor (0,5 bis 1)
Longitud de onda|Wavelength|Longueur d’onde|Wellenlänge
Dipolo de media onda|Half-wave dipole|Dipôle demi-onde|Halbwellendipol
Vertical de cuarto de onda|Quarter-wave vertical|Verticale quart d’onde|Viertelwellen-Vertikalantenne
Plan de bandas|Band plan|Plan de bandes|Bandplan
Limites segun el Reglamento de Radiocomunicaciones de la UIT; las normas nacionales pueden ser mas estrictas.|Limits per the ITU Radio Regulations; national rules may be narrower.|Limites selon le Règlement des radiocommunications de l’UIT ; les règles nationales peuvent être plus strictes.|Grenzen gemäß ITU-Vollzugsordnung für den Funkdienst; nationale Regeln können enger sein.
Buscar banda|Find band|Chercher la bande|Band suchen
Region IARU|IARU region|Région IARU|IARU-Region
Region 1: Europa, Africa y Oriente Medio|Region 1: Europe, Africa and Middle East|Région 1 : Europe, Afrique et Moyen-Orient|Region 1: Europa, Afrika und Naher Osten
Region 2: America|Region 2: the Americas|Région 2 : Amériques|Region 2: Amerika
Region 3: Asia y Pacifico|Region 3: Asia and Pacific|Région 3 : Asie et Pacifique|Region 3: Asien und Pazifik
Fuera de banda de aficionado|Outside amateur bands|Hors des bandes radioamateur|Außerhalb der Amateurfunkbänder
Desde (MHz)|From (MHz)|De (MHz)|Von (MHz)
Hasta (MHz)|To (MHz)|À (MHz)|Bis (MHz)
Codigo RST|RST code|Code RST|RST-Code
Cifra|Digit|Chiffre|Ziffer
Significado|Meaning|Signification|Bedeutung
Legibilidad (R)|Readability (R)|Lisibilité (R)|Lesbarkeit (R)
Intensidad de la senal (S)|Signal strength (S)|Force du signal (S)|Signalstärke (S)
Tono (T, solo CW)|Tone (T, CW only)|Tonalité (T, CW uniquement)|Ton (T, nur CW)
Ilegible|Unreadable|Illisible|Unlesbar
Apenas legible, algunas palabras|Barely readable, occasional words distinguishable|À peine lisible, quelques mots distinguables|Kaum lesbar, einzelne Wörter erkennbar
Legible con dificultad|Readable with considerable difficulty|Lisible avec difficulté|Mit Mühe lesbar
Legible sin dificultad|Readable with practically no difficulty|Lisible sans difficulté|Ohne Mühe lesbar
Perfectamente legible|Perfectly readable|Parfaitement lisible|Perfekt lesbar
Apenas perceptible|Faint, barely perceptible|À peine perceptible|Kaum wahrnehmbar
Muy debil|Very weak|Très faible|Sehr schwach
Debil|Weak|Faible|Schwach
Regular|Fair|Passable|Mäßig
Bastante buena|Fairly good|Assez bon|Ziemlich gut
Buena|Good|Bon|Gut
Moderadamente fuerte|Moderately strong|Moyennement fort|Mäßig stark
Fuerte|Strong|Fort|Stark
Extremadamente fuerte|Extremely strong|Extrêmement fort|Extrem stark
Zumbido de red muy aspero|Very rough mains hum|Ronflement secteur très rugueux|Sehr rauer Netzbrumm
Zumbido aspero y ancho|Rough, broad hum|Ronflement rugueux et large|Rauer, breiter Brumm
Tono aspero, rectificacion sin filtrar|Rough tone, unfiltered rectification|Tonalité rugueuse, redressement non filtré|Rauer Ton, ungefilterte Gleichrichtung
Tono aspero, algo filtrado|Rough tone, some filtering|Tonalité rugueuse, légèrement filtrée|Rauer Ton, etwas gefiltert
Tono filtrado, muy modulado por rizado|Filtered tone, strongly ripple-modulated|Tonalité filtrée, fortement modulée par l’ondulation|Gefilterter Ton, stark brummmoduliert
Tono filtrado, ligero rizado|Filtered tone, slight ripple|Tonalité filtrée, légère ondulation|Gefilterter Ton, leichte Welligkeit
Tono casi puro, rastro de rizado|Near-pure tone, trace of ripple|Tonalité quasi pure, trace d’ondulation|Fast reiner Ton, Spur von Welligkeit
Tono casi perfecto, ligera modulacion|Near-perfect tone, slight modulation|Tonalité quasi parfaite, légère modulation|Fast perfekter Ton, leichte Modulation
Tono perfecto, sin rizado|Perfect tone, no ripple|Tonalité parfaite, sans ondulation|Perfekter Ton, keine Welligkeit
Latitud no valida (-90 a 90).|Invalid latitude (-90 to 90).|Latitude non valide (−90 à 90).|Ungültiger Breitengrad (−90 bis 90).
Longitud no valida (-180 a 180).|Invalid longitude (-180 to 180).|Longitude non valide (−180 à 180).|Ungültiger Längengrad (−180 bis 180).
Longitud de locator no valida (4, 6 u 8).|Invalid locator length (4, 6 or 8).|Longueur de locator non valide (4, 6 ou 8).|Ungültige Locator-Länge (4, 6 oder 8).
Coordenadas no validas.|Invalid coordinates.|Coordonnées non valides.|Ungültige Koordinaten.
Locator Maidenhead no valido.|Invalid Maidenhead locator.|Locator Maidenhead non valide.|Ungültiger Maidenhead-Locator.
Introduce potencias validas: directa mayor que 0 y reflejada 0 o mas.|Enter valid powers: forward greater than 0 and reflected 0 or more.|Saisissez des puissances valides : directe supérieure à 0 et réfléchie égale ou supérieure à 0.|Gib gültige Leistungen ein: vorwärts größer als 0 und rückwärts 0 oder mehr.
La potencia reflejada debe ser menor que la directa.|Reflected power must be lower than forward power.|La puissance réfléchie doit être inférieure à la puissance directe.|Die reflektierte Leistung muss kleiner als die Vorwärtsleistung sein.
La ROE debe ser un numero igual o mayor que 1.|SWR must be a number equal to or greater than 1.|Le ROS doit être un nombre égal ou supérieur à 1.|Das SWR muss eine Zahl gleich oder größer als 1 sein.
Cable no reconocido.|Unknown cable.|Câble non reconnu.|Kabel nicht erkannt.
Frecuencia fuera de la tabla del cable; introduce la atenuacion del fabricante.|Frequency outside the cable table; enter the manufacturer’s attenuation.|Fréquence hors du tableau du câble ; saisissez l’atténuation du fabricant.|Frequenz außerhalb der Kabeltabelle; gib die Dämpfung des Herstellers ein.
Introduce una longitud valida (0 m o mas).|Enter a valid length (0 m or more).|Saisissez une longueur valide (0 m ou plus).|Gib eine gültige Länge ein (0 m oder mehr).
Introduce una potencia valida (0 W o mas).|Enter a valid power (0 W or more).|Saisissez une puissance valide (0 W ou plus).|Gib eine gültige Leistung ein (0 W oder mehr).
Introduce una atenuacion valida (0 dB/100 m o mas).|Enter a valid attenuation (0 dB/100 m or more).|Saisissez une atténuation valide (0 dB/100 m ou plus).|Gib eine gültige Dämpfung ein (0 dB/100 m oder mehr).
Introduce un valor de potencia valido.|Enter a valid power value.|Saisissez une valeur de puissance valide.|Gib einen gültigen Leistungswert ein.
Unidad no reconocida.|Unknown unit.|Unité non reconnue.|Einheit nicht erkannt.
La potencia en W debe ser mayor que 0.|Power in W must be greater than 0.|La puissance en W doit être supérieure à 0.|Die Leistung in W muss größer als 0 sein.
La potencia debe ser mayor que 0 W.|Power must be greater than 0 W.|La puissance doit être supérieure à 0 W.|Die Leistung muss größer als 0 W sein.
La perdida del cable debe ser 0 dB o mas.|Cable loss must be 0 dB or more.|La perte du câble doit être de 0 dB ou plus.|Die Kabeldämpfung muss 0 dB oder mehr betragen.
Introduce una ganancia de antena valida.|Enter a valid antenna gain.|Saisissez un gain d’antenne valide.|Gib einen gültigen Antennengewinn ein.
Introduce una frecuencia valida mayor que 0 MHz.|Enter a valid frequency greater than 0 MHz.|Saisissez une fréquence valide supérieure à 0 MHz.|Gib eine gültige Frequenz größer als 0 MHz ein.
El factor de velocidad debe estar entre 0,5 y 1.|The velocity factor must be between 0.5 and 1.|Le facteur de vitesse doit être compris entre 0,5 et 1.|Der Verkürzungsfaktor muss zwischen 0,5 und 1 liegen.
Region IARU no valida (1, 2 o 3).|Invalid IARU region (1, 2 or 3).|Région IARU non valide (1, 2 ou 3).|Ungültige IARU-Region (1, 2 oder 3).
Herramientas de estacion|Station tools|Outils de station|Stationswerkzeuge
Esta herramienta esta en la app de escritorio RadiCodex y en la app Android.|This tool is in the RadiCodex desktop app and the Android app.|Cet outil se trouve dans l’application de bureau RadiCodex et dans l’application Android.|Dieses Werkzeug gibt es in der RadiCodex-Desktop-App und in der Android-App.
Convierte coordenadas en locator Maidenhead y al reves.|Converts coordinates to a Maidenhead locator and back.|Convertit des coordonnées en locator Maidenhead et inversement.|Wandelt Koordinaten in einen Maidenhead-Locator um und zurück.
Distancia por el camino corto y el largo, y el rumbo para orientar la antena.|Distance by the short and long path, and the bearing to aim the antenna.|Distance par le chemin court et le chemin long, et cap pour orienter l’antenne.|Entfernung über den kurzen und langen Weg sowie die Peilung zum Ausrichten der Antenne.
Cuanto menor es la ROE, menos potencia vuelve al equipo; hasta 1,5 se considera buena.|The lower the SWR, the less power returns to the radio; up to 1.5 is considered good.|Plus le ROS est faible, moins de puissance revient vers l’émetteur ; jusqu’à 1,5 il est jugé bon.|Je niedriger das SWR, desto weniger Leistung kehrt zum Gerät zurück; bis 1,5 gilt als gut.
Estima la potencia que llega a la antena segun el cable, la frecuencia y la longitud.|Estimates the power reaching the antenna from the cable, frequency and length.|Estime la puissance qui arrive à l’antenne selon le câble, la fréquence et la longueur.|Schätzt die an der Antenne ankommende Leistung je nach Kabel, Frequenz und Länge.
Convierte entre vatios, dBm y dBW y calcula la PRA y la PIRE.|Converts between watts, dBm and dBW and calculates ERP and EIRP.|Convertit entre watts, dBm et dBW et calcule la PAR et la PIRE.|Rechnet zwischen Watt, dBm und dBW um und berechnet ERP und EIRP.
Longitud de un dipolo de media onda y de una vertical de cuarto de onda con su factor de velocidad.|Length of a half-wave dipole and a quarter-wave vertical using the velocity factor.|Longueur d’un dipôle demi-onde et d’une verticale quart d’onde avec le facteur de vitesse.|Länge eines Halbwellendipols und einer Viertelwellen-Vertikalantenne mit dem Verkürzungsfaktor.
Otra estacion|Other station|Autre station|Gegenstation
Alimentacion|Feed point|Point d’alimentation|Speisepunkt
Radiales|Radials|Radians|Radials
Mapa del mundo: introduce dos locators para ver el camino|World map: enter two locators to see the path|Carte du monde : saisissez deux locators pour voir le chemin|Weltkarte: Gib zwei Locators ein, um den Weg zu sehen
Mapa del camino entre {0} y {1}: {2} km, rumbo {3}|Map of the path between {0} and {1}: {2} km, bearing {3}|Carte du chemin entre {0} et {1} : {2} km, cap {3}|Karte des Weges zwischen {0} und {1}: {2} km, Peilung {3}
Rosa de los vientos: sin datos|Compass rose: no data|Rose des vents : aucune donnée|Windrose: keine Daten
Rosa de los vientos: rumbo corto {0}, rumbo largo {1}|Compass rose: short-path bearing {0}, long-path bearing {1}|Rose des vents : cap chemin court {0}, cap chemin long {1}|Windrose: Peilung kurzer Weg {0}, Peilung langer Weg {1}
Indicador de ROE: sin datos|SWR gauge: no data|Indicateur de ROS : aucune donnée|SWR-Anzeige: keine Daten
Indicador de ROE: {0}, zona verde (buena)|SWR gauge: {0}, green zone (good)|Indicateur de ROS : {0}, zone verte (bon)|SWR-Anzeige: {0}, grüner Bereich (gut)
Indicador de ROE: {0}, zona ambar (aceptable)|SWR gauge: {0}, amber zone (acceptable)|Indicateur de ROS : {0}, zone orange (acceptable)|SWR-Anzeige: {0}, gelber Bereich (akzeptabel)
Indicador de ROE: {0}, zona roja (mala)|SWR gauge: {0}, red zone (poor)|Indicateur de ROS : {0}, zone rouge (mauvais)|SWR-Anzeige: {0}, roter Bereich (schlecht)
Potencia reflejada: sin datos|Reflected power: no data|Puissance réfléchie : aucune donnée|Reflektierte Leistung: keine Daten
Potencia reflejada: {0} %|Reflected power: {0} %|Puissance réfléchie : {0} %|Reflektierte Leistung: {0} %
Curva de atenuacion: elige un cable de la tabla|Attenuation curve: choose a cable from the table|Courbe d’atténuation : choisissez un câble du tableau|Dämpfungskurve: Wähle ein Kabel aus der Tabelle
Atenuacion de {0} segun la frecuencia: de {1} a {2} dB/100 m|{0} attenuation by frequency: {1} to {2} dB/100 m|Atténuation du {0} selon la fréquence : de {1} à {2} dB/100 m|Dämpfung von {0} nach Frequenz: {1} bis {2} dB/100 m
Atenuacion de {0} segun la frecuencia: {1} dB/100 m a {2} MHz|{0} attenuation by frequency: {1} dB/100 m at {2} MHz|Atténuation du {0} selon la fréquence : {1} dB/100 m à {2} MHz|Dämpfung von {0} nach Frequenz: {1} dB/100 m bei {2} MHz
Reparto de potencia: introduce frecuencia, longitud y potencia|Power split: enter frequency, length and power|Répartition de la puissance : saisissez fréquence, longueur et puissance|Leistungsaufteilung: Frequenz, Länge und Leistung eingeben
Reparto de potencia: {0} W en la antena y {1} W perdidos en el cable|Power split: {0} W at the antenna and {1} W lost in the cable|Répartition de la puissance : {0} W à l’antenne et {1} W perdus dans le câble|Leistungsaufteilung: {0} W an der Antenne und {1} W im Kabel verloren
Escala de potencia: sin datos|Power scale: no data|Échelle de puissance : aucune donnée|Leistungsskala: keine Daten
Escala de potencia: {0} dBm|Power scale: {0} dBm|Échelle de puissance : {0} dBm|Leistungsskala: {0} dBm
Dibujo de antenas: introduce una frecuencia|Antenna drawing: enter a frequency|Schéma des antennes : saisissez une fréquence|Antennenzeichnung: Frequenz eingeben
Dipolo de media onda de {0} m y vertical de cuarto de onda de {1} m con radiales|Half-wave dipole of {0} m and quarter-wave vertical of {1} m with radials|Dipôle demi-onde de {0} m et verticale quart d’onde de {1} m avec radians|Halbwellendipol von {0} m und Viertelwellen-Vertikalantenne von {1} m mit Radials
Plan de bandas de la region {0}: {1} bandas, ninguna resaltada|Band plan for region {0}: {1} bands, none highlighted|Plan de bandes de la région {0} : {1} bandes, aucune en surbrillance|Bandplan der Region {0}: {1} Bänder, keines hervorgehoben
Plan de bandas de la region {0}: {1} MHz esta en la banda {2}|Band plan for region {0}: {1} MHz is in the {2} band|Plan de bandes de la région {0} : {1} MHz est dans la bande {2}|Bandplan der Region {0}: {1} MHz liegt im {2}-Band
Plan de bandas de la region {0}: {1} MHz esta fuera de las bandas|Band plan for region {0}: {1} MHz is outside the bands|Plan de bandes de la région {0} : {1} MHz est hors des bandes|Bandplan der Region {0}: {1} MHz liegt außerhalb der Bänder
E|E|E|O
O|W|O|W
Frecuencia en Hz. Flechas arriba y abajo cambian el dígito.|Frequency in Hz. Up and down arrows change the digit.|Fréquence en Hz. Les flèches haut et bas modifient le chiffre.|Frequenz in Hz. Pfeil hoch und runter ändern die Ziffer.
Bajar un paso|Step down|Descendre d’un pas|Einen Schritt tiefer
Subir un paso|Step up|Monter d’un pas|Einen Schritt höher
Paso|Step|Pas|Schritt
Senal (S-meter)|Signal (S-meter)|Signal (S-mètre)|Signal (S-Meter)
Señal recibida|Received signal|Signal reçu|Empfangenes Signal
Transmision|Transmission|Émission|Senden
Mantener para hablar|Hold to talk|Maintenir pour parler|Zum Sprechen halten
Solo recepción: TX desactivada|Receive only: TX is off|Réception seule : TX désactivée|Nur Empfang: TX ist aus
La radio no ha cambiado de frecuencia. Comprueba si está en una memoria o bloqueada.|The radio did not change frequency. Check whether it is on a memory channel or locked.|La radio n’a pas changé de fréquence. Vérifiez si elle est sur une mémoire ou verrouillée.|Das Funkgerät hat die Frequenz nicht geändert. Prüfen, ob es auf einem Speicherkanal steht oder gesperrt ist.
Estado desconocido|Unknown state|État inconnu|Status unbekannt
Control sin confirmar|Control not confirmed|Contrôle non confirmé|Kontrolle nicht bestätigt
Sin datos|No data|Pas de données|Keine Daten
Sin datos de la radio|No data from the radio|Pas de données de la radio|Keine Daten vom Funkgerät
Datos antiguos. No se sabe si la radio está en RX o en TX. Última lectura:|Old data. It is not known whether the radio is in RX or TX. Last reading:|Données anciennes. On ne sait pas si la radio est en RX ou en TX. Dernière lecture :|Alte Daten. Es ist nicht bekannt, ob das Funkgerät auf RX oder TX steht. Letzte Messung:
Mantener para transmitir|Hold to transmit|Maintenir pour émettre|Zum Senden halten
Transmitiendo...|Transmitting...|Émission en cours...|Sendet...
Sintonizando...|Tuning...|Accord en cours...|Abstimmung läuft...
Parar|Stop|Arrêter|Stopp
Parar la sintonía|Stop tuning|Arrêter l’accord|Abstimmung stoppen
Sintonía iniciada|Tuning started|Accord démarré|Abstimmung gestartet
Sintonía terminada|Tuning finished|Accord terminé|Abstimmung beendet
Sintonía terminada (ROE bruta {0}/255)|Tuning finished (raw SWR {0}/255)|Accord terminé (ROS brut {0}/255)|Abstimmung beendet (SWR roh {0}/255)
Sintonía terminada (ROE {0}:1)|Tuning finished (SWR {0}:1)|Accord terminé (ROS {0}:1)|Abstimmung beendet (SWR {0}:1)
Sintonía terminada con ROE alta (ROE bruta {0}/255)|Tuning finished with high SWR (raw SWR {0}/255)|Accord terminé avec ROS élevé (ROS brut {0}/255)|Abstimmung mit hohem SWR beendet (SWR roh {0}/255)
Sintonía terminada con ROE alta (ROE {0}:1)|Tuning finished with high SWR (SWR {0}:1)|Accord terminé avec ROS élevé (ROS {0}:1)|Abstimmung mit hohem SWR beendet (SWR {0}:1)
Sintonía terminada con ROE alta|Tuning finished with high SWR|Accord terminé avec ROS élevé|Abstimmung mit hohem SWR beendet
Sintonía cortada a los {0} s (ROE bruta {1}/255): la antena no ha sintonizado|Tuning cut after {0} s (raw SWR {1}/255): the antenna did not tune|Accord coupé après {0} s (ROS brut {1}/255) : l’antenne ne s’est pas accordée|Abstimmung nach {0} s abgebrochen (SWR roh {1}/255): Die Antenne wurde nicht abgestimmt
Sintonía abortada: {0}|Tuning aborted: {0}|Accord interrompu : {0}|Abstimmung abgebrochen: {0}
Sintonía terminada pero la radio sigue en TX: se reintenta la parada|Tuning finished but the radio is still in TX: the stop is being retried|Accord terminé mais la radio est encore en émission : l’arrêt est relancé|Abstimmung beendet, aber das Funkgerät sendet noch: Der Stopp wird wiederholt
La radio no ha confirmado la sintonía (Hamlib no informa del estado del sintonizador)|The radio did not confirm the tuning (Hamlib does not report the tuner state)|La radio n’a pas confirmé l’accord (Hamlib ne signale pas l’état du coupleur)|Das Funkgerät hat die Abstimmung nicht bestätigt (Hamlib meldet den Tunerstatus nicht)
Baja la potencia a {0} W o menos antes de sintonizar (ahora {1} W). La potencia no se cambia sola.|Lower the power to {0} W or less before tuning (now {1} W). The power is never changed automatically.|Baissez la puissance à {0} W ou moins avant l’accord (actuellement {1} W). La puissance n’est jamais modifiée automatiquement.|Reduziere die Leistung vor dem Abstimmen auf {0} W oder weniger (jetzt {1} W). Die Leistung wird nie automatisch geändert.
No se puede leer la potencia configurada: no se sintoniza sin conocerla.|The configured power cannot be read: no tuning without knowing it.|La puissance configurée est illisible : pas d’accord sans la connaître.|Die eingestellte Leistung ist nicht lesbar: Ohne sie wird nicht abgestimmt.
Nunca transmitas sin una carga adaptada o una antena conectada.|Never transmit without a matched load or a connected antenna.|N’émettez jamais sans charge adaptée ni antenne connectée.|Sende niemals ohne angepasste Last oder angeschlossene Antenne.
Sintonía correcta|Tuning succeeded|Accord réussi|Abstimmung erfolgreich
Sintonía fallida|Tuning failed|Accord échoué|Abstimmung fehlgeschlagen
Sintonía cortada por tiempo|Tuning cut at the time limit|Accord coupé à la limite de temps|Abstimmung am Zeitlimit abgebrochen
Sintonía sin verificar|Tuning not verified|Accord non vérifié|Abstimmung nicht verifiziert
La radio no indicó que el sintonizador trabajara|The radio did not report the tuner working|La radio n’a pas signalé le travail du coupleur|Das Funkgerät hat keine Tunerarbeit gemeldet
Sintonía sin verificar: la radio no indicó que el sintonizador trabajara (ROE bruta {0}/255)|Tuning not verified: the radio did not report the tuner working (raw SWR {0}/255)|Accord non vérifié : la radio n’a pas signalé le travail du coupleur (ROS brut {0}/255)|Abstimmung nicht verifiziert: Das Funkgerät hat keine Tunerarbeit gemeldet (SWR roh {0}/255)
Sintonía sin verificar: la radio no indicó que el sintonizador trabajara (ROE {0}:1)|Tuning not verified: the radio did not report the tuner working (SWR {0}:1)|Accord non vérifié : la radio n’a pas signalé le travail du coupleur (ROS {0}:1)|Abstimmung nicht verifiziert: Das Funkgerät hat keine Tunerarbeit gemeldet (SWR {0}:1)
Sintonía sin verificar: la radio no indicó que el sintonizador trabajara|Tuning not verified: the radio did not report the tuner working|Accord non vérifié : la radio n’a pas signalé le travail du coupleur|Abstimmung nicht verifiziert: Das Funkgerät hat keine Tunerarbeit gemeldet
ROE {0}:1|SWR {0}:1|ROS {0}:1|SWR {0}:1
TX apagado verificado|TX off verified|Émission coupée vérifiée|Senden aus bestätigt
TX sin verificar: la radio puede seguir transmitiendo|TX not verified: the radio may still be transmitting|Émission non vérifiée : la radio peut encore émettre|Senden nicht bestätigt: Das Funkgerät sendet möglicherweise noch
{0}/255 (pendiente de fuente)|{0}/255 (pending source)|{0}/255 (source en attente)|{0}/255 (Quelle ausstehend)
Al soltar, perder la conexión o cambiar de pestaña se corta la transmisión.|Releasing, losing the connection or switching tabs stops the transmission.|Relâcher, perdre la connexion ou changer d’onglet coupe l’émission.|Loslassen, Verbindungsverlust oder Tabwechsel beendet das Senden.
Sin operador|No operator|Aucun opérateur|Kein Bediener
Tienes el control|You have control|Vous avez le contrôle|Du hast die Kontrolle
Otro operador tiene el control|Another operator has control|Un autre opérateur a le contrôle|Ein anderer Bediener hat die Kontrolle
Estación y turnos|Station and turns|Station et tours|Station und Reihenfolge
Reservar un equipo|Book a radio|Réserver un équipement|Funkgerät reservieren
Equipo|Radio|Équipement|Funkgerät
Inicio (hora local)|Start (local time)|Début (heure locale)|Beginn (Ortszeit)
Duración en minutos|Duration in minutes|Durée en minutes|Dauer in Minuten
Reservar|Book|Réserver|Reservieren
Una reserva da preferencia para tomar el control; no se lo quita a quien ya lo tiene ni permite transmitir.|A booking gives priority to take control; it does not remove control from whoever has it and does not allow transmitting.|Une réservation donne la priorité pour prendre le contrôle ; elle ne le retire pas à celui qui l’a et n’autorise pas l’émission.|Eine Reservierung gibt Vorrang bei der Übernahme der Kontrolle; sie nimmt sie niemandem weg und erlaubt kein Senden.
Recibiendo|Receiving|En réception|Empfang
Solo recepción|Receive only|Réception seule|Nur Empfang
Sin conexión|Offline|Hors ligne|Keine Verbindung
En mantenimiento|Under maintenance|En maintenance|In Wartung
Es tu turno. Toma el control antes de un minuto.|It is your turn. Take control within one minute.|C’est votre tour. Prenez le contrôle dans la minute.|Du bist an der Reihe. Übernimm die Kontrolle innerhalb einer Minute.
Estás en la cola de turnos.|You are in the queue.|Vous êtes dans la file d’attente.|Du bist in der Warteschlange.
En espera:|Waiting:|En attente :|Wartend:
Dejar el turno|Leave the queue|Quitter la file|Warteschlange verlassen
Pedir turno|Ask for a turn|Demander un tour|Anstellen
Tu reserva|Your booking|Votre réservation|Deine Reservierung
Reservado|Booked|Réservé|Reserviert
Indica el inicio y la duración de la reserva.|Enter the start and duration of the booking.|Indiquez le début et la durée de la réservation.|Gib Beginn und Dauer der Reservierung an.
Hay otro operador con turno en este equipo.|Another operator has the turn on this radio.|Un autre opérateur a son tour sur cet équipement.|Ein anderer Bediener ist an diesem Funkgerät an der Reihe.
El equipo está reservado ahora por otro operador.|The radio is booked by another operator now.|L’équipement est réservé en ce moment par un autre opérateur.|Das Funkgerät ist gerade von einem anderen Bediener reserviert.
Los turnos solo se piden desde la red de la estación. Desde fuera puedes reservar.|Turns can only be requested from the station’s network. From outside you can book.|Les tours se demandent seulement depuis le réseau de la station. De l’extérieur, vous pouvez réserver.|Anstellen geht nur im Netz der Station. Von außen kannst du reservieren.
Ya tienes el control.|You already have control.|Vous avez déjà le contrôle.|Du hast die Kontrolle bereits.
No se ha podido guardar la reserva.|The booking could not be saved.|La réservation n’a pas pu être enregistrée.|Die Reservierung konnte nicht gespeichert werden.
El equipo está libre: puedes tomar el control sin turno.|The radio is free: you can take control without a turn.|L’équipement est libre : vous pouvez prendre le contrôle sans tour.|Das Funkgerät ist frei: Du kannst die Kontrolle ohne Anstellen übernehmen.
La cola de turnos está llena.|The queue is full.|La file d’attente est pleine.|Die Warteschlange ist voll.
Reserva entre 10 minutos y 4 horas, como máximo a 14 días.|Book between 10 minutes and 4 hours, at most 14 days ahead.|Réservez entre 10 minutes et 4 heures, au plus 14 jours à l’avance.|Reserviere zwischen 10 Minuten und 4 Stunden, höchstens 14 Tage im Voraus.
Ese horario ya está reservado.|That time is already booked.|Cet horaire est déjà réservé.|Diese Zeit ist bereits reserviert.
Has llegado al máximo de reservas.|You have reached the maximum number of bookings.|Vous avez atteint le nombre maximal de réservations.|Du hast die Höchstzahl an Reservierungen erreicht.
Reserva no encontrada.|Booking not found.|Réservation introuvable.|Reservierung nicht gefunden.
Reservas de equipos|Radio bookings|Réservations d’équipements|Funkgerät-Reservierungen
Otro operador tiene el control.|Another operator has control.|Un autre opérateur a le contrôle.|Ein anderer Bediener hat die Kontrolle.
El equipo no se puede controlar ahora.|The radio cannot be controlled right now.|L’équipement ne peut pas être contrôlé maintenant.|Das Gerät kann gerade nicht gesteuert werden.
Ya controlas otro equipo.|You already control another radio.|Vous contrôlez déjà un autre équipement.|Sie steuern bereits ein anderes Gerät.
Toma antes el control del equipo.|Take control of the radio first.|Prenez d’abord le contrôle de l’équipement.|Übernehmen Sie zuerst die Kontrolle über das Gerät.
Radio conectada|Radio connected|Radio connectée|Funkgerät verbunden
Radio sin conexión|Radio offline|Radio hors ligne|Funkgerät offline
Reconectando...|Reconnecting...|Reconnexion...|Verbinde neu...
Espectro de la radio|Radio spectrum|Spectre de la radio|Funkgerät-Spektrum
Disponible próximamente para este modelo|Coming soon for this model|Bientôt disponible pour ce modèle|Demnächst für dieses Modell verfügbar
Espectro Flex: pendiente de fuente (usa el audio para la cascada)|Flex spectrum: pending source (use audio for the waterfall)|Spectre Flex : source en attente (utilisez l’audio pour la cascade)|Flex-Spektrum: Quelle ausstehend (Audio für das Wasserfall nutzen)
Llegará con el audio remoto (banda de paso)|Coming with remote audio (passband)|Arrivera avec l’audio distant (bande passante)|Kommt mit dem Remote-Audio (Durchlassbereich)
Este modelo no ofrece espectro|This model offers no spectrum|Ce modèle n’offre pas de spectre|Dieses Modell bietet kein Spektrum
Token no válido.|Invalid token.|Jeton non valide.|Ungültiges Token.
Falta el token. Abre la dirección completa que muestra el agente (con #token=...).|Token missing. Open the full address shown by the agent (with #token=...).|Jeton manquant. Ouvrez l’adresse complète affichée par l’agent (avec #token=...).|Token fehlt. Öffne die vollständige vom Agenten angezeigte Adresse (mit #token=...).
Darme de alta en esta estación|Sign up on this station|M’inscrire sur cette station|Auf dieser Station registrieren
Pega el enlace de invitación que te ha dado el administrador.|Paste the invitation link the administrator gave you.|Collez le lien d’invitation donné par l’administrateur.|Füge den Einladungslink ein, den du vom Administrator erhalten hast.
Nombre de este dispositivo|Name of this device|Nom de cet appareil|Name dieses Geräts
Dar de alta|Sign up|S’inscrire|Registrieren
Comprueba que el administrador ve este número:|Check that the administrator sees this number:|Vérifiez que l’administrateur voit ce numéro :|Prüfe, dass der Administrator diese Nummer sieht:
Huella de la estación:|Station fingerprint:|Empreinte de la station :|Fingerabdruck der Station:
Esperando la confirmación del administrador…|Waiting for the administrator’s confirmation…|En attente de la confirmation de l’administrateur…|Warte auf die Bestätigung des Administrators…
Olvidar este navegador|Forget this browser|Oublier ce navigateur|Diesen Browser vergessen
Enlace de invitación no válido.|Invalid invitation link.|Lien d’invitation non valide.|Ungültiger Einladungslink.
La invitación ha caducado.|The invitation has expired.|L’invitation a expiré.|Die Einladung ist abgelaufen.
El administrador ha rechazado el alta.|The administrator rejected the sign-up.|L’administrateur a refusé l’inscription.|Der Administrator hat die Registrierung abgelehnt.
Este navegador no permite guardar la clave.|This browser does not allow saving the key.|Ce navigateur ne permet pas d’enregistrer la clé.|Dieser Browser erlaubt das Speichern des Schlüssels nicht.
Solicitud rechazada.|Request rejected.|Demande refusée.|Anfrage abgelehnt.
El nombre debe tener entre 1 y 40 caracteres.|The name must be between 1 and 40 characters.|Le nom doit comporter entre 1 et 40 caractères.|Der Name muss zwischen 1 und 40 Zeichen lang sein.
Latencia: --|Latency: --|Latence : --|Latenz: --
Latencia: Baja ({0} ms)|Latency: Low ({0} ms)|Latence : faible ({0} ms)|Latenz: niedrig ({0} ms)
Latencia: Media ({0} ms)|Latency: Medium ({0} ms)|Latence : moyenne ({0} ms)|Latenz: mittel ({0} ms)
Latencia: Alta ({0} ms)|Latency: High ({0} ms)|Latence : élevée ({0} ms)|Latenz: hoch ({0} ms)
Fin|End|Fin|Ende
Paneles de control|Control panels|Panneaux de commande|Bedienfelder
Niveles|Levels|Niveaux|Pegel
Registro|Log|Journal|Protokoll
Bandas|Bands|Bandes|Bänder
Filtros|Filters|Filtres|Filter
Funciones del receptor|Receiver functions|Fonctions du récepteur|Empfängerfunktionen
Banda 160 m|160 m band|Bande 160 m|160-m-Band
Banda 80 m|80 m band|Bande 80 m|80-m-Band
Banda 60 m|60 m band|Bande 60 m|60-m-Band
Banda 40 m|40 m band|Bande 40 m|40-m-Band
Banda 30 m|30 m band|Bande 30 m|30-m-Band
Banda 20 m|20 m band|Bande 20 m|20-m-Band
Banda 17 m|17 m band|Bande 17 m|17-m-Band
Banda 15 m|15 m band|Bande 15 m|15-m-Band
Banda 12 m|12 m band|Bande 12 m|12-m-Band
Banda 10 m|10 m band|Bande 10 m|10-m-Band
Banda 6 m|6 m band|Bande 6 m|6-m-Band
Banda 2 m|2 m band|Bande 2 m|2-m-Band
Banda 70 cm|70 cm band|Bande 70 cm|70-cm-Band
Filtro 1|Filter 1|Filtre 1|Filter 1
Filtro 2|Filter 2|Filtre 2|Filter 2
Filtro 3|Filter 3|Filtre 3|Filter 3
Volumen|Volume|Volume|Lautstärke
Receptor SUB|SUB receiver|Récepteur SUB|SUB-Empfänger
Señal del receptor SUB|SUB receiver signal|Signal du récepteur SUB|Signal des SUB-Empfängers
Volumen SUB|SUB volume|Volume SUB|SUB-Lautstärke
Silenciador SUB|SUB squelch|Squelch SUB|SUB-Rauschsperre
El audio remoto es un solo canal: según la radio, SUB puede oírse mezclado con MAIN o no oírse.|Remote audio is a single channel: depending on the radio, SUB may be heard mixed with MAIN or not at all.|L'audio distant est un seul canal : selon la radio, SUB peut être mélangé à MAIN ou ne pas être audible.|Das Fernaudio ist ein einziger Kanal: Je nach Funkgerät ist SUB mit MAIN gemischt oder gar nicht zu hören.
La radio no ha cambiado la doble escucha.|The radio did not change dual receive.|La radio n'a pas changé la double réception.|Das Funkgerät hat den Doppelempfang nicht geändert.
Ganancia RF|RF gain|Gain RF|HF-Verstärkung
Potencia TX|TX power|Puissance TX|Sendeleistung
Preamplificador|Preamplifier|Préamplificateur|Vorverstärker
Atenuador|Attenuator|Atténuateur|Abschwächer
AGC apagado|AGC off|AGC désactivé|AGC aus
AGC rápido|AGC fast|AGC rapide|AGC schnell
AGC medio|AGC medium|AGC moyen|AGC mittel
AGC lento|AGC slow|AGC lent|AGC langsam
AGC activo|AGC active|AGC actif|AGC aktiv
Medidor de agujas cruzadas: potencia y ROE|Cross-needle meter: power and SWR|Mesureur à aiguilles croisées : puissance et ROS|Kreuzzeigerinstrument: Leistung und SWR
Volumen de escucha en este equipo|Listening volume on this device|Volume d’écoute sur cet appareil|Hörlautstärke auf diesem Gerät
Volumen del altavoz de la radio|Radio speaker volume|Volume du haut-parleur de la radio|Lautstärke des Funkgerätelautsprechers
Altavoz de la radio|Radio speaker|Haut-parleur de la radio|Lautsprecher des Funkgeräts
Rueda de sintonía: gírala con el dedo, el ratón o las flechas|Tuning dial: turn it with your finger, the mouse or the arrow keys|Molette d’accord : tournez-la avec le doigt, la souris ou les flèches|Abstimmrad: mit Finger, Maus oder Pfeiltasten drehen
Cascada, toca para sintonizar|Waterfall, tap to tune|Cascade, touchez pour accorder|Wasserfall, zum Abstimmen antippen
Cascada del audio recibido, toca para elegir la frecuencia de audio|Waterfall of the received audio, tap to choose the audio frequency|Cascade de l’audio reçu, touchez pour choisir la fréquence audio|Wasserfall des empfangenen Tons, zum Wählen der Audiofrequenz antippen
Activar audio para ver la cascada|Turn on audio to see the waterfall|Activer l’audio pour voir la cascade|Ton einschalten, um den Wasserfall zu sehen
Mapa de estaciones recibidas|Map of received stations|Carte des stations reçues|Karte der empfangenen Stationen
Mapa de estaciones recibidas (|Map of received stations (|Carte des stations reçues (|Karte der empfangenen Stationen (
Recibida|Received|Reçue|Empfangen
Llama CQ|Calling CQ|Appelle CQ|Ruft CQ
La estás llamando|You are calling it|Vous l’appelez|Sie rufen sie
En tu libro|In your log|Dans votre carnet|In Ihrem Logbuch
Cada estación se ilumina donde está al recibirla. Sin locator, el lugar es aproximado y sale del indicativo.|Each station lights up where it is when you receive it. Without a locator the place is approximate and comes from the callsign.|Chaque station s’allume à sa position quand vous la recevez. Sans locator, le lieu est approximatif et vient de l’indicatif.|Jede Station leuchtet beim Empfang an ihrem Ort auf. Ohne Locator ist der Ort ungefähr und stammt aus dem Rufzeichen.
Lugar aproximado|Approximate place|Lieu approximatif|Ungefährer Ort
Anotar en el libro|Add to the log|Noter dans le carnet|Ins Logbuch eintragen
Locator de la estación (se guarda solo en este navegador)|Station locator (kept only in this browser)|Locator de la station (conservé uniquement dans ce navigateur)|Locator der Station (nur in diesem Browser gespeichert)
No se pudo cargar el contorno de los continentes; las estaciones se ven igual.|The outline of the continents could not be loaded; the stations are still shown.|Le contour des continents n’a pas pu être chargé ; les stations restent visibles.|Die Umrisse der Kontinente konnten nicht geladen werden; die Stationen werden trotzdem angezeigt.
Silenciador|Squelch|Silencieux|Rauschsperre
SPLIT apagado|SPLIT off|SPLIT désactivé|SPLIT aus
Transmite aquí|Transmits here|Émet ici|Sendet hier
Escuchando|Listening|En écoute|Empfängt
Dial del VFO B: mueve la frecuencia de emisión|VFO B dial: moves the transmit frequency|Molette du VFO B : déplace la fréquence d’émission|Rad für VFO B: verändert die Sendefrequenz
Dial VFO B: activa SPLIT o SAT para usarlo.|VFO B dial: turn on SPLIT or SAT to use it.|Molette VFO B : activez SPLIT ou SAT pour l’utiliser.|Rad VFO B: zum Benutzen SPLIT oder SAT einschalten.
Dial VFO B: frecuencia de emisión|VFO B dial: transmit frequency|Molette VFO B : fréquence d’émission|Rad VFO B: Sendefrequenz
Esta radio no deja mover el VFO B a distancia.|This radio does not let VFO B be moved remotely.|Cette radio ne permet pas de déplacer le VFO B à distance.|Dieses Funkgerät erlaubt keine Fernabstimmung von VFO B.
Ancho del filtro|Filter width|Largeur du filtre|Filterbreite
Ancho|Width|Largeur|Breite
Desplazamiento del filtro|Filter shift|Décalage du filtre|Filterverschiebung
Desplazar|Shift|Décalage|Shift
PBT interior|Inner PBT|PBT intérieur|Inneres PBT
PBT exterior|Outer PBT|PBT extérieur|Äußeres PBT
Frecuencia del filtro de ranura|Notch frequency|Fréquence du filtre coupe-bande|Notch-Frequenz
Posición del filtro de ranura|Notch position|Position du filtre coupe-bande|Notch-Position
Ranura|Notch|Coupe-bande|Notch
Filtros de audio de la radio|Radio audio filters|Filtres audio de la radio|Audiofilter des Funkgeräts
Memorias rápidas|Quick memories|Mémoires rapides|Schnellspeicher
Pulsa un hueco vacío para guardar la frecuencia y el modo. Para cambiar uno ocupado, pulsa antes Guardar. Se quedan en este navegador.|Press an empty slot to save the frequency and mode. To change a used one, press Save first. They stay in this browser.|Touchez un emplacement vide pour enregistrer la fréquence et le mode. Pour en modifier un occupé, touchez d’abord Enregistrer. Ils restent dans ce navigateur.|Drücken Sie einen leeren Platz, um Frequenz und Betriebsart zu speichern. Um einen belegten zu ändern, zuerst Speichern drücken. Sie bleiben in diesem Browser.
Cluster DX sin configurar: se activa en el panel de la estación, en Ajustes.|DX cluster not set up: turn it on in the station panel, under Settings.|Cluster DX non configuré : activez-le dans le panneau de la station, dans Réglages.|DX-Cluster nicht eingerichtet: im Panel der Station unter Einstellungen einschalten.
En espera|On standby|En attente|In Bereitschaft
DX cluster|DX cluster|Cluster DX|DX-Cluster
Mostrar DX cluster|Show DX cluster|Afficher le cluster DX|DX-Cluster anzeigen
Contacto en curso|Current contact|Contact en cours|Aktueller Kontakt
Tu indicativo|Your callsign|Votre indicatif|Ihr Rufzeichen
Estación DX|DX station|Station DX|DX-Station
Locator DX|DX locator|Locator DX|DX-Locator
Informe (dB)|Report (dB)|Report (dB)|Rapport (dB)
Elige una estación en la lista o en el mapa: los mensajes se escriben solos y queda marcado el que toca. Cada uno sale solo cuando pulsas Transmitir.|Pick a station in the list or on the map: the messages are written for you and the one that comes next is marked. Each one goes out only when you press Transmit.|Choisissez une station dans la liste ou sur la carte : les messages s’écrivent tout seuls et le suivant est marqué. Chacun n’est émis que lorsque vous appuyez sur Transmettre.|Wählen Sie eine Station in der Liste oder auf der Karte: Die Nachrichten werden geschrieben und die nächste ist markiert. Jede wird nur gesendet, wenn Sie auf Senden drücken.
Escribe tu indicativo para preparar los mensajes.|Enter your callsign to prepare the messages.|Saisissez votre indicatif pour préparer les messages.|Geben Sie Ihr Rufzeichen ein, um die Nachrichten vorzubereiten.
Mensajes preparados|Prepared messages|Messages préparés|Vorbereitete Nachrichten
Canales guardados|Saved channels|Canaux enregistrés|Gespeicherte Kanäle
Canales guardados (|Saved channels (|Canaux enregistrés (|Gespeicherte Kanäle (
Nombre del canal|Channel name|Nom du canal|Kanalname
Guardar la frecuencia actual|Save the current frequency|Enregistrer la fréquence actuelle|Aktuelle Frequenz speichern
No caben más canales: borra alguno.|No room for more channels: delete one.|Plus de place pour des canaux : supprimez-en un.|Kein Platz für weitere Kanäle: Löschen Sie einen.
Avisos de estaciones DX en directo. Los operadores los ven en la pestaña DX y en el mapa de digitales, y sintonizan con un toque.|Live DX station spots. Operators see them in the DX tab and on the digital modes map, and tune with one tap.|Annonces de stations DX en direct. Les opérateurs les voient dans l’onglet DX et sur la carte des modes numériques, et s’accordent d’une touche.|DX-Meldungen live. Operatoren sehen sie im Reiter DX und auf der Karte der Digimodes und stimmen mit einem Tippen ab.
Servidor|Server|Serveur|Server
El indicativo se envía al servidor sin cifrar, como hace cualquier programa de cluster. Usa el tuyo.|The callsign is sent to the server unencrypted, as any cluster program does. Use your own.|L’indicatif est envoyé au serveur sans chiffrement, comme le fait tout programme de cluster. Utilisez le vôtre.|Das Rufzeichen wird unverschlüsselt an den Server gesendet, wie bei jedem Clusterprogramm. Verwenden Sie Ihr eigenes.
Guardar y conectar|Save and connect|Enregistrer et connecter|Speichern und verbinden
Desactivar cluster DX|Turn off DX cluster|Désactiver le cluster DX|DX-Cluster ausschalten
Revisa el servidor, el puerto y el indicativo del cluster DX.|Check the DX cluster server, port and callsign.|Vérifiez le serveur, le port et l’indicatif du cluster DX.|Prüfen Sie Server, Port und Rufzeichen des DX-Clusters.
Activa el modo multioperador para usar el cluster DX.|Turn on multi-operator mode to use the DX cluster.|Activez le mode multi-opérateur pour utiliser le cluster DX.|Schalten Sie den Multioperator-Modus ein, um den DX-Cluster zu nutzen.
Arranca la estación para usar el cluster DX.|Start the station to use the DX cluster.|Démarrez la station pour utiliser le cluster DX.|Starten Sie die Station, um den DX-Cluster zu nutzen.
Cluster DX sin configurar.|DX cluster not set up.|Cluster DX non configuré.|DX-Cluster nicht eingerichtet.
Conectando con el cluster DX…|Connecting to the DX cluster…|Connexion au cluster DX…|Verbindung zum DX-Cluster…
Mapa del mundo centrado en la estación, con la dirección de la antena|World map centred on the station, with the antenna heading|Carte du monde centrée sur la station, avec la direction de l’antenne|Weltkarte mit der Station in der Mitte und der Antennenrichtung
Toca el lugar del mundo al que quieres apuntar y pulsa Mover.|Tap the part of the world you want to point at and press Move.|Touchez l’endroit du monde vers lequel pointer, puis appuyez sur Déplacer.|Tippen Sie auf den Ort der Welt, auf den die Antenne zeigen soll, und drücken Sie auf Bewegen.
Escribe el locator de la estación para ver el mapa centrado en ella.|Enter the station locator to see the map centred on it.|Saisissez le locator de la station pour voir la carte centrée sur elle.|Geben Sie den Locator der Station ein, um die Karte darauf zu zentrieren.
No se pudo cargar el contorno de los continentes.|The outline of the continents could not be loaded.|Impossible de charger le contour des continents.|Die Umrisse der Kontinente konnten nicht geladen werden.
Azimut fuera de los límites del rotor.|Azimuth outside the rotor limits.|Azimut hors des limites du rotor.|Azimut außerhalb der Rotorgrenzen.
PBT 1|PBT 1|PBT 1|PBT 1
PBT 2|PBT 2|PBT 2|PBT 2
Acceso rápido|Quick access|Accès rapide|Schnellzugriff
Modo satélite: recibe en una banda y transmite en otra|Satellite mode: receives on one band and transmits on another|Mode satellite : reçoit sur une bande et émet sur une autre|Satellitenbetrieb: empfängt auf einem Band und sendet auf einem anderen
Copiar el VFO activo al otro|Copy the active VFO to the other one|Copier le VFO actif vers l’autre|Aktiven VFO in den anderen kopieren
Intercambiar los dos VFO|Swap the two VFOs|Permuter les deux VFO|Beide VFO tauschen
Filtro de ranura automático (ANF)|Automatic notch filter (ANF)|Filtre coupe-bande automatique (ANF)|Automatisches Notchfilter (ANF)
Filtro de ranura manual (MN)|Manual notch filter (MN)|Filtre coupe-bande manuel (MN)|Manuelles Notchfilter (MN)
Pico de audio para CW (APF)|Audio peak filter for CW (APF)|Filtre de crête audio pour la CW (APF)|Audio-Peak-Filter für CW (APF)
Transmite en|Transmits on|Émet sur|Sendet auf
Nueva frecuencia de emisión (MHz)|New transmit frequency (MHz)|Nouvelle fréquence d’émission (MHz)|Neue Sendefrequenz (MHz)
Fijar|Set|Régler|Einstellen
Si no se conoce la frecuencia de emisión y la estación tiene rangos permitidos, no se transmite.|If the transmit frequency is not known and the station has allowed ranges, it does not transmit.|Si la fréquence d’émission est inconnue et que la station a des plages autorisées, elle n’émet pas.|Ist die Sendefrequenz unbekannt und hat die Station erlaubte Bereiche, wird nicht gesendet.
Escuchar en otra radio|Listen on another radio|Écouter sur une autre radio|Auf einem anderen Funkgerät hören
Recibe con otra radio o un SDR de la estación y transmite con esta. Usa auriculares: puedes oírte a ti mismo.|Receive with another radio or an SDR of the station and transmit with this one. Use headphones: you may hear yourself.|Recevez avec une autre radio ou un SDR de la station et émettez avec celle-ci. Utilisez un casque : vous pouvez vous entendre.|Empfangen Sie mit einem anderen Funkgerät oder SDR der Station und senden Sie mit diesem. Verwenden Sie Kopfhörer: Sie können sich selbst hören.
Radio para escuchar|Radio to listen on|Radio d’écoute|Funkgerät zum Hören
Dejar de escuchar|Stop listening|Arrêter l’écoute|Hören beenden
Recibe en|Receives on|Reçoit sur|Empfängt auf
Volumen de la otra radio|Volume of the other radio|Volume de l’autre radio|Lautstärke des anderen Funkgeräts
Bajar un paso la otra radio|Tune the other radio one step down|Baisser l’autre radio d’un pas|Anderes Funkgerät einen Schritt tiefer
Subir un paso la otra radio|Tune the other radio one step up|Monter l’autre radio d’un pas|Anderes Funkgerät einen Schritt höher
Mover las dos|Move both|Déplacer les deux|Beide verstellen
Nueva frecuencia de recepción (MHz)|New receive frequency (MHz)|Nouvelle fréquence de réception (MHz)|Neue Empfangsfrequenz (MHz)
Sintonizar|Tune|Accorder|Abstimmen
Con «Mover las dos», la emisión de esta radio cambia lo mismo que la recepción de la otra. Mientras transmites no se mueve ninguna.|With “Move both”, this radio’s transmit frequency changes by the same amount as the other radio’s receive frequency. Neither moves while you transmit.|Avec « Déplacer les deux », l’émission de cette radio change autant que la réception de l’autre. Aucune ne bouge pendant l’émission.|Mit „Beide verstellen“ ändert sich die Sendefrequenz dieses Geräts um denselben Betrag wie die Empfangsfrequenz des anderen. Während des Sendens bewegt sich keines.
Todavía no se conocen las dos frecuencias.|The two frequencies are not known yet.|Les deux fréquences ne sont pas encore connues.|Die beiden Frequenzen sind noch nicht bekannt.
Este navegador no permite recibir audio.|This browser cannot receive audio.|Ce navigateur ne permet pas de recevoir l’audio.|Dieser Browser kann kein Audio empfangen.
Se ha cortado el audio de la otra radio.|The other radio’s audio was cut off.|L’audio de l’autre radio a été coupé.|Der Ton des anderen Funkgeräts wurde unterbrochen.
La radio no admite cambiar de VFO.|The radio does not support changing VFO.|La radio ne permet pas de changer de VFO.|Das Funkgerät unterstützt keinen VFO-Wechsel.
La radio no admite SPLIT.|The radio does not support SPLIT.|La radio ne prend pas en charge le SPLIT.|Das Funkgerät unterstützt kein SPLIT.
La radio no admite esta orden de VFO.|The radio does not support this VFO command.|La radio ne prend pas en charge cette commande de VFO.|Das Funkgerät unterstützt diesen VFO-Befehl nicht.
La radio no admite fijar la frecuencia de emisión.|The radio does not support setting the transmit frequency.|La radio ne permet pas de régler la fréquence d’émission.|Das Funkgerät erlaubt kein Einstellen der Sendefrequenz.
Activa SPLIT o SAT para usar otra frecuencia de emisión.|Turn on SPLIT or SAT to use another transmit frequency.|Activez SPLIT ou SAT pour utiliser une autre fréquence d’émission.|Schalten Sie SPLIT oder SAT ein, um eine andere Sendefrequenz zu nutzen.
La radio no ha cambiado el modo satélite.|The radio did not change satellite mode.|La radio n’a pas changé le mode satellite.|Das Funkgerät hat den Satellitenbetrieb nicht geändert.
Supresor de ruido impulsivo (NB)|Noise blanker (NB)|Réducteur de bruit impulsif (NB)|Störaustaster (NB)
Reduccion de ruido (NR)|Noise reduction (NR)|Réduction de bruit (NR)|Rauschminderung (NR)
Acoplador de antena (ATU)|Antenna tuner (ATU)|Boîte d’accord (ATU)|Antennentuner (ATU)
Sintonizar el acoplador (TUNE)|Tune the antenna tuner (TUNE)|Lancer l’accord (TUNE)|Tuner abstimmen (TUNE)
Accesorios de la estación|Station accessories|Accessoires de la station|Stationszubehör
Amplificador: pendiente de fuente|Amplifier: pendiente de fuente (no protocol source)|Amplificateur : pendiente de fuente (aucune source de protocole)|Endstufe: pendiente de fuente (keine Protokollquelle)
Amplificador: STANDBY|Amplifier: STANDBY|Amplificateur : STANDBY|Endstufe: STANDBY
Amplificador: OPERATE|Amplifier: OPERATE|Amplificateur : OPERATE|Endstufe: OPERATE
Amplificador: FALLO|Amplifier: FAULT|Amplificateur : DÉFAUT|Endstufe: FEHLER
Poner el amplificador en OPERATE|Set the amplifier to OPERATE|Mettre l’amplificateur en OPERATE|Endstufe auf OPERATE schalten
Poner el amplificador en STANDBY|Set the amplifier to STANDBY|Mettre l’amplificateur en STANDBY|Endstufe auf STANDBY schalten
Nunca transmitas sin una carga o antena adaptada.|Never transmit without a matched load or antenna.|Ne transmettez jamais sans charge ou antenne adaptée.|Sende niemals ohne angepasste Last oder Antenne.
Acoplador: pendiente de fuente|Tuner: pendiente de fuente (no protocol source)|Coupleur : pendiente de fuente (aucune source de protocole)|Tuner: pendiente de fuente (keine Protokollquelle)
Acoplador: en reposo|Tuner: idle|Coupleur : au repos|Tuner: Ruhe
Acoplador: sintonizando|Tuner: tuning|Coupleur : accord en cours|Tuner: Abstimmung läuft
Últimos cambios de esta sesión|Latest changes this session|Derniers changements de cette session|Letzte Änderungen dieser Sitzung
Sin eventos todavía.|No events yet.|Aucun événement pour l’instant.|Noch keine Ereignisse.
Modo cambiado a {0}|Mode changed to {0}|Mode changé en {0}|Betriebsart geändert auf {0}
Sintonizada {0} Hz|Tuned to {0} Hz|Accordé sur {0} Hz|Abgestimmt auf {0} Hz
TX iniciado|TX started|TX démarré|TX gestartet
TX terminado ({0} s)|TX ended ({0} s)|TX terminé ({0} s)|TX beendet ({0} s)
Audio|Audio|Audio|Audio
Próximamente|Coming soon|Bientôt disponible|Demnächst
Bloquear|Lock|Verrouiller|Sperren
Bloqueado|Locked|Verrouillé|Gesperrt
Recepción|Receive|Réception|Empfang
Leer valor|Read value|Lire la valeur|Wert lesen
Ajuste no aplicado.|Setting not applied.|Réglage non appliqué.|Einstellung nicht übernommen.
Ajustes de la radio|Radio settings|Réglages de la radio|Funkgeräte-Einstellungen
Nunca transmitas sin una carga o antena adaptada. Los ajustes se rechazan mientras se transmite.|Never transmit without a matched load or antenna. Settings are refused while transmitting.|Ne transmettez jamais sans charge ou antenne adaptée. Les réglages sont refusés pendant l’émission.|Niemals ohne angepasste Last oder Antenne senden. Einstellungen werden während des Sendens abgelehnt.
Leer ajustes|Read settings|Lire les réglages|Einstellungen lesen
Buscar ajuste|Search setting|Rechercher un réglage|Einstellung suchen
Esta radio no tiene protocolo de ajustes remoto con fuente documentada.|This radio has no remote settings protocol with a documented source.|Cette radio n’a pas de protocole de réglages à distance avec source documentée.|Dieses Funkgerät hat kein Fern-Einstellungsprotokoll mit dokumentierter Quelle.
Valor no disponible (la radio responde ?;)|Value not available (the radio answers ?;)|Valeur indisponible (la radio répond ?;)|Wert nicht verfügbar (das Funkgerät antwortet ?;)
Solo el operador con el control puede cambiar ajustes.|Only the operator in control can change settings.|Seul l’opérateur ayant le contrôle peut modifier les réglages.|Nur der Bediener mit Kontrolle kann Einstellungen ändern.
Bloquear PTT y sintonía|Lock PTT and tuning|Verrouiller le PTT et l’accord|PTT und Abstimmung sperren
Sintonia por arrastre|Drag to tune|Accord par glissement|Abstimmen durch Ziehen
Frecuencia en MHz (o con k, m, Hz)|Frequency in MHz (or with k, m, Hz)|Fréquence en MHz (ou avec k, m, Hz)|Frequenz in MHz (oder mit k, m, Hz)
Frecuencia no válida.|Invalid frequency.|Fréquence non valide.|Ungültige Frequenz.
Volver a RadiCodex|Back to RadiCodex|Retour à RadiCodex|Zurück zu RadiCodex
Activa JavaScript para configurar la estacion remota.|Enable JavaScript to set up the remote station.|Activez JavaScript pour configurer la station distante.|Aktiviere JavaScript, um die Fernstation einzurichten.
Radio de la estacion|Station radio|Radio de la station|Funkgerät der Station
Buscar radio|Search radio|Rechercher une radio|Funkgerät suchen
Enlace|Link|Liaison|Verbindung
USB / serie|USB / serial|USB / série|USB / seriell
Red (LAN / WiFi)|Network (LAN / WiFi)|Réseau (LAN / WiFi)|Netzwerk (LAN / WLAN)
Puerto serie|Serial port|Port série|Serieller Port
Velocidad (baudios)|Speed (baud)|Vitesse (bauds)|Geschwindigkeit (Baud)
Direccion de red (equipo:puerto)|Network address (host:port)|Adresse réseau (hôte:port)|Netzwerkadresse (Host:Port)
Radios USB detectadas|Detected USB radios|Radios USB détectées|Erkannte USB-Funkgeräte
Buscar de nuevo|Search again|Rechercher à nouveau|Erneut suchen
No se detecto ninguna radio USB.|No USB radio detected.|Aucune radio USB détectée.|Kein USB-Funkgerät erkannt.
Usar|Use|Utiliser|Verwenden
Rotor (opcional)|Rotator (optional)|Rotor (facultatif)|Rotor (optional)
Rotor|Rotator|Rotor|Rotor
Sin rotor|No rotator|Sans rotor|Kein Rotor
Puerto del rotor|Rotator port|Port du rotor|Rotor-Port
Rele (opcional)|Relay (optional)|Relais (facultatif)|Relais (optional)
URL del rele|Relay URL|URL du relais|Relais-URL
Nombre de la estacion|Station name|Nom de la station|Name der Station
Secreto del rele|Relay secret|Secret du relais|Relais-Geheimnis
Deja vacio para conservar el secreto guardado.|Leave empty to keep the saved secret.|Laissez vide pour conserver le secret enregistré.|Leer lassen, um das gespeicherte Geheimnis zu behalten.
Escucha del agente|Agent listening|Écoute de l’agent|Lauschen des Agenten
Solo este equipo|This computer only|Cet ordinateur uniquement|Nur dieser Computer
Red local (LAN)|Local network (LAN)|Réseau local (LAN)|Lokales Netzwerk (LAN)
Guardar configuracion|Save settings|Enregistrer la configuration|Einstellungen speichern
Iniciar estacion|Start station|Démarrer la station|Station starten
Detener estacion|Stop station|Arrêter la station|Station stoppen
Configuracion guardada.|Settings saved.|Configuration enregistrée.|Einstellungen gespeichert.
Estacion en marcha.|Station running.|Station en marche.|Station läuft.
Estacion detenida.|Station stopped.|Station arrêtée.|Station gestoppt.
Activo|Active|Actif|Aktiv
Parado|Stopped|Arrêté|Gestoppt
Agente remoto|Remote agent|Agent distant|Fernagent
Conectado|Connected|Connecté|Verbunden
Desconectado|Disconnected|Déconnecté|Getrennt
Rele|Relay|Relais|Relais
Sin rele|No relay|Sans relais|Kein Relais
Consola web|Web console|Console web|Web-Konsole
Enlaces de emparejamiento|Pairing links|Liens d’appairage|Kopplungslinks
PIN de configuración|Setup PIN|PIN de configuration|Einrichtungs-PIN
Entrar|Sign in|Entrer|Anmelden
Escribe el PIN de configuración que aparece en la consola de la estacion.|Enter the setup PIN shown on the station console.|Saisissez le PIN de configuration affiché sur la console de la station.|Gib die Einrichtungs-PIN ein, die auf der Konsole der Station angezeigt wird.
Activar audio de la radio|Turn on radio audio|Activer l’audio de la radio|Funkgerät-Audio einschalten
Detener audio de la radio|Turn off radio audio|Arrêter l’audio de la radio|Funkgerät-Audio ausschalten
Audio no configurado|Audio not configured|Audio non configuré|Audio nicht konfiguriert
Este navegador no permite audio de transmisión|This browser does not support transmit audio|Ce navigateur ne permet pas l’audio d’émission|Dieser Browser unterstützt kein Sendeaudio
No se pudo conectar el audio.|Could not connect the audio.|Impossible de connecter l’audio.|Audio konnte nicht verbunden werden.
Volumen local|Local volume|Volume local|Lokale Lautstärke
Nivel de recepción|Receive level|Niveau de réception|Empfangspegel
Nivel del micrófono|Microphone level|Niveau du microphone|Mikrofonpegel
Ganancia de micrófono|Microphone gain|Gain du microphone|Mikrofonverstärkung
Medidores de transmisión|Transmit meters|Indicateurs d’émission|Sendeanzeigen
PO|PO|PO|PO
ALC|ALC|ALC|ALC
ROE alta|High SWR|ROS élevé|Hohes SWR
La radio no ha iniciado la sintonía (revisa el sintonizador/ATAS en el equipo)|The radio did not start tuning (check the tuner/ATAS on the unit)|La radio n’a pas lancé l’accord (vérifiez le coupleur/ATAS sur l’appareil)|Das Funkgerät hat den Abstimmvorgang nicht gestartet (Tuner/ATAS am Gerät prüfen)
ROE alta: transmisión cortada|High SWR: transmission cut|ROS élevé : émission coupée|Hohes SWR: Sendung abgebrochen
Búfer de audio: {0} ms, cortes: {1}, descartado: {2} ms|Audio buffer: {0} ms, gaps: {1}, dropped: {2} ms|Tampon audio : {0} ms, coupures : {1}, supprimé : {2} ms|Audiopuffer: {0} ms, Aussetzer: {1}, verworfen: {2} ms
No se pudo acceder al micrófono.|Could not access the microphone.|Impossible d’accéder au microphone.|Zugriff auf das Mikrofon nicht möglich.
Permitir micrófono|Allow microphone|Autoriser le microphone|Mikrofon erlauben
No se ha encontrado ningún micrófono.|No microphone was found.|Aucun microphone n’a été trouvé.|Es wurde kein Mikrofon gefunden.
Para transmitir en voz hace falta un micrófono: permite el acceso al micrófono en el navegador.|A microphone is needed to transmit voice: allow microphone access in the browser.|Un microphone est nécessaire pour émettre en phonie : autorisez l’accès au microphone dans le navigateur.|Zum Senden von Sprache ist ein Mikrofon nötig: Erlaube dem Browser den Zugriff auf das Mikrofon.
Transmitiendo|Transmitting|En émission|Sendet
La transmisión de audio no está permitida.|Audio transmission is not allowed.|La transmission audio n’est pas autorisée.|Audioübertragung ist nicht erlaubt.
Activa el audio para ver el espectro de la banda de paso.|Turn on audio to see the passband spectrum.|Activez l’audio pour voir le spectre de la bande passante.|Schalte das Audio ein, um das Durchlassbereich-Spektrum zu sehen.
Espectro de audio de la banda de paso|Passband audio spectrum|Spectre audio de la bande passante|Audiospektrum des Durchlassbereichs
Escala nativa de la radio: pendiente de fuente. Activa el audio para ver la cascada de la banda de paso.|Native radio scope: pending a source. Turn on audio to see the passband waterfall.|Échelle native de la radio : en attente de source. Activez l’audio pour voir la cascade de la bande passante.|Natives Radio-Scope: Quelle ausstehend. Schalte das Audio ein, um den Durchlassbereich-Wasserfall zu sehen.
Cascada de audio de la banda de paso; pulsa para sintonizar en BLU|Passband audio waterfall; click to tune in SSB|Cascade audio de la bande passante ; cliquez pour accorder en BLU|Audio-Wasserfall des Durchlassbereichs; klicken zum Abstimmen in SSB
Pausar cascada|Pause waterfall|Mettre la cascade en pause|Wasserfall pausieren
Paleta|Palette|Palette|Palette
Calor|Heat|Chaleur|Hitze
Hielo|Ice|Glace|Eis
Grises|Gray|Gris|Grau
Suelo dB|Floor dB|Plancher dB|Untergrenze dB
Techo dB|Ceiling dB|Plafond dB|Obergrenze dB
Pulsar la cascada sintoniza solo en BLU/USB/LSB. No transmitas sin antena o carga adaptada.|Clicking the waterfall tunes in SSB/USB/LSB only. Do not transmit without an antenna or matched load.|Un clic sur la cascade n’accorde qu’en BLU/USB/LSB. Ne transmettez pas sans antenne ni charge adaptée.|Ein Klick auf den Wasserfall stimmt nur in SSB/USB/LSB ab. Nicht ohne Antenne oder angepasste Last senden.
Audio de la radio|Radio audio|Audio de la radio|Funkgerät-Audio
Entrada de audio de la radio (códec USB)|Radio audio input (USB codec)|Entrée audio de la radio (codec USB)|Audioeingang des Funkgeräts (USB-Codec)
Salida de audio hacia la radio (códec USB)|Audio output to the radio (USB codec)|Sortie audio vers la radio (codec USB)|Audioausgang zum Funkgerät (USB-Codec)
Sin audio|No audio|Sans audio|Kein Audio
En el Yaesu FTX-1 el códec USB aparece como "USB Audio Device" (C-Media 0D8C:0016). Ajusta el origen de modulación USB de la radio según su manual para voz o datos por USB.|On the Yaesu FTX-1 the USB codec appears as "USB Audio Device" (C-Media 0D8C:0016). Set the radio's USB modulation source per its manual for voice or data over USB.|Sur le Yaesu FTX-1, le codec USB apparaît comme « USB Audio Device » (C-Media 0D8C:0016). Réglez la source de modulation USB de la radio selon son manuel pour la voix ou les données par USB.|Beim Yaesu FTX-1 erscheint der USB-Codec als „USB Audio Device“ (C-Media 0D8C:0016). Stelle die USB-Modulationsquelle des Funkgeräts gemäß Handbuch für Sprache oder Daten über USB ein.
Antenas|Antennas|Antennes|Antennen
Disenador y analizador de antenas de hilo para HF y VHF. Los calculos se hacen en este navegador.|Wire antenna designer and analyzer for HF and VHF. Calculations run in this browser.|Concepteur et analyseur d’antennes filaires pour HF et VHF. Les calculs se font dans ce navigateur.|Entwurfs- und Analysewerkzeug für Drahtantennen für KW und UKW. Die Berechnungen laufen in diesem Browser.
Solo simulacion: conductores perfectos, sin suelo con perdidas. Comprueba la antena con un analizador antes de transmitir y no transmitas nunca sin una antena o carga adaptada.|Simulation only: perfect conductors, no lossy ground. Check the antenna with an analyzer before transmitting and never transmit without a matched antenna or load.|Simulation uniquement : conducteurs parfaits, pas de sol avec pertes. Vérifiez l’antenne avec un analyseur avant d’émettre et n’émettez jamais sans antenne ou charge adaptée.|Nur Simulation: ideale Leiter, kein verlustbehafteter Boden. Antenne vor dem Senden mit einem Analysator prüfen und nie ohne angepasste Antenne oder Last senden.
Radio y bandas|Radio and bands|Radio et bandes|Funkgerät und Bänder
Elige una radio|Choose a radio|Choisissez une radio|Funkgerät wählen
Sin banda|No band|Aucune bande|Kein Band
Elige una radio para limitar las bandas a las que puede transmitir.|Choose a radio to limit the bands to those it can transmit on.|Choisissez une radio pour limiter les bandes à celles sur lesquelles elle peut émettre.|Funkgerät wählen, um die Bänder auf die Sendebänder zu beschränken.
Bandas de TX: pendiente de fuente.|TX bands: pendiente de fuente (no source).|Bandes TX : pendiente de fuente (aucune source).|TX-Bänder: pendiente de fuente (keine Quelle).
Plantilla|Template|Modèle|Vorlage
Tipo de antena|Antenna type|Type d’antenne|Antennentyp
V invertida|Inverted V|V inversé|Inverted-V
Dipolo multibanda con trampas|Multiband trap dipole|Dipôle multibande à trappes|Mehrband-Trapdipol
Altura sobre el suelo (m)|Height above ground (m)|Hauteur au-dessus du sol (m)|Höhe über Grund (m)
Impedancia de referencia (ohm)|Reference impedance (ohm)|Impédance de référence (ohm)|Bezugsimpedanz (Ohm)
Radio del hilo (mm)|Wire radius (mm)|Rayon du fil (mm)|Drahtradius (mm)
Tierra perfecta (sin perdidas del suelo)|Perfect ground (no ground loss)|Sol parfait (sans pertes du sol)|Perfekter Boden (ohne Bodenverluste)
Bandas (MHz, de 2 a 5, separadas por comas)|Bands (MHz, 2 to 5, comma separated)|Bandes (MHz, de 2 à 5, séparées par des virgules)|Bänder (MHz, 2 bis 5, durch Komma getrennt)
Fijar en las trampas|Fix in the traps|Fixer dans les trappes|In den Traps festlegen
Condensador C (calcula L)|Capacitor C (computes L)|Condensateur C (calcule L)|Kondensator C (berechnet L)
Bobina L (calcula C)|Coil L (computes C)|Bobine L (calcule C)|Spule L (berechnet C)
Valor fijado (pF o uH)|Fixed value (pF or uH)|Valeur fixée (pF ou uH)|Festgelegter Wert (pF oder uH)
Q de la bobina (0 = sin perdidas)|Coil Q (0 = lossless)|Q de la bobine (0 = sans pertes)|Spulengüte Q (0 = verlustfrei)
Crear plantilla|Create template|Créer le modèle|Vorlage erstellen
Hilos y cargas|Wires and loads|Fils et charges|Drähte und Lasten
Tabla de hilos|Wire table|Tableau des fils|Drahttabelle
Tabla de cargas|Load table|Tableau des charges|Lasttabelle
N.|No.|N°|Nr.
x1 (m)|x1 (m)|x1 (m)|x1 (m)
y1 (m)|y1 (m)|y1 (m)|y1 (m)
z1 (m)|z1 (m)|z1 (m)|z1 (m)
x2 (m)|x2 (m)|x2 (m)|x2 (m)
y2 (m)|y2 (m)|y2 (m)|y2 (m)
z2 (m)|z2 (m)|z2 (m)|z2 (m)
Radio (m)|Radius (m)|Rayon (m)|Radius (m)
Segmentos|Segments|Segments|Segmente
Acción|Action|Action|Aktion
Anadir hilo|Add wire|Ajouter un fil|Draht hinzufügen
Hilo de alimentacion|Feed wire|Fil d’alimentation|Speisedraht
Posicion de la alimentacion (0 a 1)|Feed position (0 to 1)|Position de l’alimentation (0 à 1)|Speiseposition (0 bis 1)
Hilo|Wire|Fil|Draht
Posición|Position|Position|Position
R (ohm)|R (ohm)|R (ohm)|R (Ohm)
L (uH)|L (uH)|L (uH)|L (uH)
C (pF)|C (pF)|C (pF)|C (pF)
Serie|Series|Série|Reihe
Paralelo|Parallel|Parallèle|Parallel
Trampa LC|LC trap|Trappe LC|LC-Trap
Anadir carga|Add load|Ajouter une charge|Last hinzufügen
Geometria|Geometry|Géométrie|Geometrie
2D planta (XY)|2D plan (XY)|2D plan (XY)|2D Draufsicht (XY)
2D alzado (XZ)|2D elevation (XZ)|2D élévation (XZ)|2D Aufriss (XZ)
Giro (grados)|Rotation (degrees)|Rotation (degrés)|Drehung (Grad)
Elevacion de la vista (grados)|View elevation (degrees)|Élévation de la vue (degrés)|Ansichtselevation (Grad)
Analisis|Analysis|Analyse|Analyse
Frecuencia inicial (MHz)|Start frequency (MHz)|Fréquence de début (MHz)|Startfrequenz (MHz)
Frecuencia final (MHz)|End frequency (MHz)|Fréquence de fin (MHz)|Endfrequenz (MHz)
Puntos|Points|Points|Punkte
Ajuste automatico|Automatic tuning|Réglage automatique|Automatische Abstimmung
Escala global|Global scale|Échelle globale|Globale Skalierung
Escala por hilo|Scale per wire|Échelle par fil|Skalierung pro Draht
Calcular barrido|Run sweep|Calculer le balayage|Wobbelung berechnen
Ajustar a SWR minimo|Tune for minimum SWR|Régler pour un ROS minimal|Auf minimales SWR abstimmen
Calcular radiacion|Compute radiation|Calculer le rayonnement|Strahlung berechnen
Progreso del calculo|Calculation progress|Progression du calcul|Berechnungsfortschritt
Curva de SWR: sin datos.|SWR curve: no data.|Courbe de ROS : aucune donnée.|SWR-Kurve: keine Daten.
Resistencia y reactancia: sin datos.|Resistance and reactance: no data.|Résistance et réactance : aucune donnée.|Wirk- und Blindwiderstand: keine Daten.
Carta de Smith: sin datos.|Smith chart: no data.|Abaque de Smith : aucune donnée.|Smith-Diagramm: keine Daten.
Radiacion|Radiation|Rayonnement|Strahlung
Sin calcular.|Not computed.|Non calculé.|Nicht berechnet.
Corte en azimut: sin datos.|Azimuth cut: no data.|Coupe en azimut : aucune donnée.|Azimutschnitt: keine Daten.
Corte en elevacion: sin datos.|Elevation cut: no data.|Coupe en élévation : aucune donnée.|Elevationsschnitt: keine Daten.
Diagrama 3D: sin datos.|3D pattern: no data.|Diagramme 3D : aucune donnée.|3D-Diagramm: keine Daten.
Adaptacion y coaxial|Matching and coax|Adaptation et coaxial|Anpassung und Koax
Balun o unun|Balun or unun|Balun ou unun|Balun oder Unun
Factor de velocidad|Velocity factor|Facteur de vélocité|Verkürzungsfaktor
Perdida (dB por 100 m)|Loss (dB per 100 m)|Perte (dB par 100 m)|Dämpfung (dB pro 100 m)
Longitud del coaxial (m)|Coax length (m)|Longueur du coaxial (m)|Koaxlänge (m)
Impedancia del coaxial (ohm)|Coax impedance (ohm)|Impédance du coaxial (ohm)|Koaximpedanz (Ohm)
Calcular adaptacion|Compute matching|Calculer l’adaptation|Anpassung berechnen
Medida|Measurement|Mesure|Messung
Importar medida (CSV)|Import measurement (CSV)|Importer une mesure (CSV)|Messung importieren (CSV)
Sin medida importada.|No measurement imported.|Aucune mesure importée.|Keine Messung importiert.
Medir SWR desde la radio|Measure SWR from radio|Mesurer le ROS depuis la radio|SWR vom Funkgerät messen
La aplicacion nunca pone la radio en transmision: transmite tu y la aplicacion solo lee el medidor mientras la radio indique TX. Nunca transmitas sin una carga adaptada o una antena.|The app never keys the radio: you transmit and the app only reads the meter while the radio reports TX. Never transmit without a matched load or an antenna.|L’application ne met jamais la radio en émission : c’est vous qui émettez et elle ne lit l’instrument que lorsque la radio indique TX. N’émettez jamais sans charge adaptée ou antenne.|Die App sendet nie selbst: Sie senden, und sie liest das Messinstrument nur, solange das Funkgerät TX meldet. Senden Sie nie ohne angepasste Last oder Antenne.
Iniciar medida de SWR|Start SWR measurement|Démarrer la mesure du ROS|SWR-Messung starten
Parar medida de SWR|Stop SWR measurement|Arrêter la mesure du ROS|SWR-Messung stoppen
Borrar puntos de SWR|Clear SWR points|Effacer les points de ROS|SWR-Punkte löschen
Medida de SWR parada.|SWR measurement stopped.|Mesure du ROS arrêtée.|SWR-Messung gestoppt.
Radio no conectada.|Radio not connected.|Radio non connectée.|Funkgerät nicht verbunden.
Medidor de SWR por CAT de esta radio: pendiente de fuente.|SWR meter via CAT for this radio: pendiente de fuente (no source).|Instrument de ROS via CAT de cette radio : pendiente de fuente (aucune source).|SWR-Messinstrument per CAT für dieses Funkgerät: pendiente de fuente (keine Quelle).
Sin lectura de SWR valida.|No valid SWR reading.|Aucune lecture de ROS valide.|Keine gültige SWR-Messung.
Lectura ignorada.|Reading ignored.|Lecture ignorée.|Messwert ignoriert.
Conectar FTX-1 por Web Serial|Connect FTX-1 over Web Serial|Connecter le FTX-1 via Web Serial|FTX-1 per Web Serial verbinden
Desconectar Web Serial|Disconnect Web Serial|Déconnecter Web Serial|Web Serial trennen
Web Serial no disponible en este navegador.|Web Serial is not available in this browser.|Web Serial n’est pas disponible dans ce navigateur.|Web Serial ist in diesem Browser nicht verfügbar.
Conectado por Web Serial al FTX-1 (solo lectura).|Connected to the FTX-1 over Web Serial (read only).|Connecté au FTX-1 via Web Serial (lecture seule).|Per Web Serial mit dem FTX-1 verbunden (nur Lesen).
Conexion Web Serial cerrada.|Web Serial connection closed.|Connexion Web Serial fermée.|Web-Serial-Verbindung geschlossen.
No se pudo leer el FTX-1 por Web Serial.|Could not read the FTX-1 over Web Serial.|Impossible de lire le FTX-1 via Web Serial.|Der FTX-1 konnte nicht per Web Serial gelesen werden.
Asesor de antena|Antenna advisor|Conseiller d’antenne|Antennenberater
Cada sugerencia indica el numero calculado del que parte.|Every suggestion shows the computed number it comes from.|Chaque suggestion indique le nombre calculé dont elle provient.|Jeder Vorschlag nennt die berechnete Zahl, aus der er stammt.
Revisar el diseno|Review the design|Examiner la conception|Entwurf prüfen
Plantilla creada. Calcula el barrido para ver el SWR.|Template created. Run the sweep to see the SWR.|Modèle créé. Calculez le balayage pour voir le ROS.|Vorlage erstellt. Wobbelung berechnen, um das SWR zu sehen.
Calculando el barrido...|Running the sweep...|Calcul du balayage...|Wobbelung wird berechnet...
Barrido terminado.|Sweep finished.|Balayage terminé.|Wobbelung abgeschlossen.
Ajustando las dimensiones...|Tuning the dimensions...|Réglage des dimensions...|Abmessungen werden abgestimmt...
Ajuste terminado.|Tuning finished.|Réglage terminé.|Abstimmung abgeschlossen.
Calculando la radiacion...|Computing the radiation...|Calcul du rayonnement...|Strahlung wird berechnet...
Radiacion calculada.|Radiation computed.|Rayonnement calculé.|Strahlung berechnet.
Calcula primero el barrido.|Run the sweep first.|Calculez d’abord le balayage.|Zuerst die Wobbelung berechnen.
CW por el manipulador de la radio|CW through the radio's own keyer|CW par le manipulateur de la radio|CW über den Tastgeber des Funkgeräts
El CW remoto está desactivado hasta que el operador lo active en el agente. Transmite solo con una carga o antena adaptada. Esc lo para.|Remote CW stays disabled until the operator enables it at the agent. Transmit only into a matched load or antenna. Esc stops it.|Le CW distant reste désactivé tant que l’opérateur ne l’active pas sur l’agent. N’émettez que sur une charge ou une antenne adaptée. Échap l’arrête.|Remote-CW bleibt deaktiviert, bis der Operator es am Agenten aktiviert. Nur auf eine angepasste Last oder Antenne senden. Esc stoppt es.
Texto|Text|Texte|Text
CW remoto: desactivado en el agente|Remote CW: disabled at the agent|CW distant : désactivé sur l’agent|Remote-CW: am Agenten deaktiviert
CW remoto: listo|Remote CW: ready|CW distant : prêt|Remote-CW: bereit
CW remoto: transmitiendo|Remote CW: sending|CW distant : émission en cours|Remote-CW: sendet
Velocidad (WPM)|Speed (WPM)|Vitesse (WPM)|Geschwindigkeit (WPM)
Enviar CW|Send CW|Envoyer CW|CW senden
Parar CW|Stop CW|Arrêter CW|CW stoppen
Memorias F1-F8|Memories F1-F8|Mémoires F1-F8|Speicher F1-F8
Indicativo del corresponsal|Other station callsign|Indicatif du correspondant|Rufzeichen der Gegenstation
Control RST|RST report|Report RST|RST-Rapport
Numero|Number|Numéro|Nummer
Resonancia en {0} MHz, por debajo de la banda (objetivo {1} MHz): acorta cada brazo {2} mm (brazo actual {3} m).|Resonance at {0} MHz, below the band (target {1} MHz): shorten each arm by {2} mm (current arm {3} m).|Résonance à {0} MHz, sous la bande (cible {1} MHz) : raccourcissez chaque brin de {2} mm (brin actuel {3} m).|Resonanz bei {0} MHz, unter dem Band (Ziel {1} MHz): jeden Arm um {2} mm kürzen (aktueller Arm {3} m).
Resonancia en {0} MHz, por encima de la banda (objetivo {1} MHz): alarga cada brazo {2} mm (brazo actual {3} m).|Resonance at {0} MHz, above the band (target {1} MHz): lengthen each arm by {2} mm (current arm {3} m).|Résonance à {0} MHz, au-dessus de la bande (cible {1} MHz) : allongez chaque brin de {2} mm (brin actuel {3} m).|Resonanz bei {0} MHz, über dem Band (Ziel {1} MHz): jeden Arm um {2} mm verlängern (aktueller Arm {3} m).
Sin cruce de X en el barrido: X = {0} ohm a {1} MHz con pendiente {2} ohm/MHz; la resonancia queda hacia {3} MHz.|No X zero crossing in the sweep: X = {0} ohm at {1} MHz with slope {2} ohm/MHz; resonance lies near {3} MHz.|Pas de passage à zéro de X dans le balayage : X = {0} ohm à {1} MHz, pente {2} ohm/MHz ; la résonance se situe vers {3} MHz.|Kein Nulldurchgang von X in der Wobbelung: X = {0} Ohm bei {1} MHz, Steigung {2} Ohm/MHz; die Resonanz liegt bei etwa {3} MHz.
R = {0} ohm a {1} MHz con Z0 = {2} ohm: el transformador 1:{3} lleva R a {4} ohm (SWR resistivo {5}).|R = {0} ohm at {1} MHz with Z0 = {2} ohm: the 1:{3} transformer brings R to {4} ohm (resistive SWR {5}).|R = {0} ohm à {1} MHz avec Z0 = {2} ohm : le transformateur 1:{3} ramène R à {4} ohm (ROS résistif {5}).|R = {0} Ohm bei {1} MHz mit Z0 = {2} Ohm: der 1:{3}-Übertrager bringt R auf {4} Ohm (resistives SWR {5}).
Trampa de {0} MHz: L y C resuenan en {1} MHz; con C = {2} pF usa L = {3} uH.|Trap for {0} MHz: L and C resonate at {1} MHz; with C = {2} pF use L = {3} uH.|Trappe de {0} MHz : L et C résonnent à {1} MHz ; avec C = {2} pF utilisez L = {3} uH.|Trap für {0} MHz: L und C schwingen bei {1} MHz; mit C = {2} pF L = {3} uH verwenden.
Red L a {0} MHz para Z = {1} ohm hacia Z0 = {2} ohm: serie {3}, paralelo {4}.|L-network at {0} MHz for Z = {1} ohm to Z0 = {2} ohm: series {3}, shunt {4}.|Réseau en L à {0} MHz pour Z = {1} ohm vers Z0 = {2} ohm : série {3}, parallèle {4}.|L-Netzwerk bei {0} MHz für Z = {1} Ohm auf Z0 = {2} Ohm: Reihe {3}, parallel {4}.
SWR {0} a {1} MHz (limite {2}): no hay correcciones que proponer.|SWR {0} at {1} MHz (limit {2}): no corrections to suggest.|ROS {0} à {1} MHz (limite {2}) : aucune correction à proposer.|SWR {0} bei {1} MHz (Grenze {2}): keine Korrekturen vorzuschlagen.
SWR minimo {0} en {1} MHz, fuera de la banda {2}-{3} MHz.|Minimum SWR {0} at {1} MHz, outside the {2}-{3} MHz band.|ROS minimal {0} à {1} MHz, hors de la bande {2}-{3} MHz.|Minimales SWR {0} bei {1} MHz, außerhalb des Bandes {2}-{3} MHz.
Pendiente de validar con hardware real. El rotor solo se mueve con una orden tuya y se para al cerrar o perder la conexión.|Not yet validated on real hardware. The rotator only moves on your command and stops when you close or lose the connection.|Pas encore validé sur du matériel réel. Le rotor ne bouge que sur votre ordre et s’arrête à la fermeture ou à la perte de connexion.|Noch nicht an echter Hardware geprüft. Der Rotor bewegt sich nur auf deinen Befehl und stoppt beim Schließen oder Verbindungsverlust.
Posición (azimut / elevación):|Position (azimuth / elevation):|Position (azimut / élévation) :|Position (Azimut / Elevation):
Límites (azimut / elevación):|Limits (azimuth / elevation):|Limites (azimut / élévation) :|Grenzen (Azimut / Elevation):
Calibración (azimut / elevación):|Calibration (azimuth / elevation):|Étalonnage (azimut / élévation) :|Kalibrierung (Azimut / Elevation):
Velocidad y finales de carrera: pendiente de fuente|Speed and limit switches: pending a source|Vitesse et fins de course : en attente de source|Geschwindigkeit und Endschalter: Quelle ausstehend
La parada del rotor no esta confirmada: pulsa Parar.|The rotator stop is not confirmed: press Stop.|L’arrêt du rotor n’est pas confirmé : appuyez sur Arrêter.|Der Rotor-Stopp ist nicht bestätigt: Stopp drücken.
Azimut objetivo|Target azimuth|Azimut cible|Zielazimut
Elevación objetivo|Target elevation|Élévation cible|Zielelevation
Leer posición|Read position|Lire la position|Position lesen
Aparcar|Park|Parquer|Parken
Seguimiento de satélite|Satellite tracking|Suivi de satellite|Satellitenverfolgung
Archivo de pase del planificador|Pass file from the planner|Fichier de passage du planificateur|Passdatei des Planers
Seguir el pase|Follow the pass|Suivre le passage|Überflug verfolgen
Dejar de seguir|Stop following|Arrêter le suivi|Verfolgung beenden
Tienes el control del rotor|You control the rotator|Vous contrôlez le rotor|Du steuerst den Rotor
Movimiento activado|Motion enabled|Mouvement activé|Bewegung aktiviert
Otro operador tiene el control del rotor.|Another operator controls the rotator.|Un autre opérateur contrôle le rotor.|Ein anderer Bediener steuert den Rotor.
El movimiento del rotor está desactivado en la estación.|Rotator motion is disabled at the station.|Le mouvement du rotor est désactivé à la station.|Die Rotorbewegung ist an der Station deaktiviert.
Se perdio el control del rotor.|Rotator control was lost.|Le contrôle du rotor a été perdu.|Die Rotorsteuerung ging verloren.
No se puede hablar con rotctld.|Cannot talk to rotctld.|Impossible de communiquer avec rotctld.|Kommunikation mit rotctld nicht möglich.
Respuesta no válida de rotctld.|Invalid reply from rotctld.|Réponse non valide de rotctld.|Ungültige Antwort von rotctld.
Posición del rotor no válida.|Invalid rotator position.|Position du rotor non valide.|Ungültige Rotorposition.
rotctld ha rechazado la orden.|rotctld rejected the command.|rotctld a refusé la commande.|rotctld hat den Befehl abgelehnt.
Orden de rotor no válida.|Invalid rotator command.|Commande de rotor non valide.|Ungültiger Rotorbefehl.
No hay posición de aparcado configurada.|No park position is configured.|Aucune position de parcage n’est configurée.|Keine Parkposition konfiguriert.
Orden repetida o cancelada.|Repeated or cancelled command.|Commande répétée ou annulée.|Wiederholter oder abgebrochener Befehl.
El rotor está cerrado.|The rotator is closed.|Le rotor est fermé.|Der Rotor ist geschlossen.
Error del rotor.|Rotator error.|Erreur du rotor.|Rotorfehler.
Este equipo ha sido retirado por el titular de la estación. Para volver a conectarte pide una invitación nueva y vuelve a darte de alta.|This device was removed by the station owner. To connect again, ask for a new invitation and enrol again.|Cet appareil a été retiré par le titulaire de la station. Pour vous reconnecter, demandez une nouvelle invitation et inscrivez-vous de nouveau.|Dieses Gerät wurde vom Stationsinhaber entfernt. Um dich wieder zu verbinden, fordere eine neue Einladung an und melde dich erneut an.
Archivo de pase no válido.|Invalid pass file.|Fichier de passage non valide.|Ungültige Passdatei.
El pase dura mas de 30 minutos.|The pass lasts more than 30 minutes.|Le passage dure plus de 30 minutes.|Der Überflug dauert mehr als 30 Minuten.
Pase terminado.|Pass finished.|Passage terminé.|Überflug beendet.
Satélite bajo el horizonte: el rotor espera.|Satellite below the horizon: the rotator waits.|Satellite sous l’horizon : le rotor attend.|Satellit unter dem Horizont: der Rotor wartet.
Azimut fuera de los límites del rotor: el rotor espera.|Azimuth outside the rotator limits: the rotator waits.|Azimut hors des limites du rotor : le rotor attend.|Azimut außerhalb der Rotorgrenzen: der Rotor wartet.
Exportar pase para el rotor (.json)|Export pass for the rotator (.json)|Exporter le passage pour le rotor (.json)|Überflug für den Rotor exportieren (.json)
Archivo de pase para el rotor generado.|Rotator pass file generated.|Fichier de passage pour le rotor généré.|Passdatei für den Rotor erzeugt.
No hay ningun pase seleccionado.|No pass is selected.|Aucun passage n’est sélectionné.|Es ist kein Überflug ausgewählt.
Permitir mover el rotor|Allow moving the rotator|Autoriser le mouvement du rotor|Rotorbewegung erlauben
Desactivado por defecto: sin esto el rotor solo se lee.|Off by default: without it the rotator is read-only.|Désactivé par défaut : sans cela le rotor est en lecture seule.|Standardmäßig aus: ohne dies wird der Rotor nur gelesen.
Evidencia del perfil: documentada|Profile evidence: documented|Preuve du profil : documentée|Profilnachweis: dokumentiert
Evidencia del perfil: probada en banco|Profile evidence: bench-tested|Preuve du profil : testée sur banc|Profilnachweis: am Prüfstand getestet
Evidencia del perfil: validada en hardware|Profile evidence: validated on hardware|Preuve du profil : validée sur matériel|Profilnachweis: an Hardware validiert
Movimiento deshabilitado: el perfil solo esta documentado.|Motion disabled: the profile is only documented.|Mouvement désactivé : le profil est seulement documenté.|Bewegung deaktiviert: das Profil ist nur dokumentiert.
Aparcado: azimut|Park: azimuth|Parcage : azimut|Parken: Azimut
Aparcado: elevacion|Park: elevation|Parcage : élévation|Parken: Elevation
Calibracion: azimut|Calibration: azimuth|Étalonnage : azimut|Kalibrierung: Azimut
Calibracion: elevacion|Calibration: elevation|Étalonnage : élévation|Kalibrierung: Elevation
Ajustando ATAS... {0} s / {1} s máx.|Tuning ATAS... {0} s / {1} s max.|Accord ATAS... {0} s / {1} s max.|ATAS wird abgestimmt... {0} s / {1} s max.
Ajustando el acoplador... {0} s / {1} s máx.|Tuning the tuner... {0} s / {1} s max.|Accord du coupleur... {0} s / {1} s max.|Tuner wird abgestimmt... {0} s / {1} s max.
Ajustando ATAS... {0} s|Tuning ATAS... {0} s|Accord ATAS... {0} s|ATAS wird abgestimmt... {0} s
Ajustando el acoplador... {0} s|Tuning the tuner... {0} s|Accord du coupleur... {0} s|Tuner wird abgestimmt... {0} s
Modo temporal de ajuste: la radio lo restaura sola al terminar.|Temporary tuning mode: the radio restores it by itself when finished.|Mode d’accord temporaire : la radio le rétablit seule à la fin.|Temporärer Abstimmmodus: Das Funkgerät stellt ihn am Ende selbst wieder her.
Modo de ajuste (temporal)|Tuning mode (temporary)|Mode d’accord (temporaire)|Abstimmmodus (temporär)
Cerrar el resultado de la sintonía|Close the tuning result|Fermer le résultat de l’accord|Abstimmergebnis schließen
Cerrar|Close|Fermer|Schließen
Lectura final de ROE {0}:1 (aproximada)|Final SWR reading {0}:1 (approximate)|Lecture finale du ROS {0}:1 (approximative)|Endgültiger SWR-Wert {0}:1 (ungefähr)
Lectura final de ROE {0}:1|Final SWR reading {0}:1|Lecture finale du ROS {0}:1|Endgültiger SWR-Wert {0}:1
Lectura final de ROE: sin lectura|Final SWR reading: none|Lecture finale du ROS : aucune|Endgültiger SWR-Wert: keiner
Tiempo máximo de ajuste alcanzado|Maximum tuning time reached|Durée maximale d’accord atteinte|Maximale Abstimmzeit erreicht
La radio avisó de ROE alta|The radio warned of high SWR|La radio a signalé un ROS élevé|Das Funkgerät meldete hohes SWR
ROE final alta|High final SWR|ROS final élevé|Hohes End-SWR
Sin latido del operador: PTT off|No operator heartbeat: PTT off|Pas de signal de l’opérateur : PTT off|Kein Bediener-Heartbeat: PTT off
Límite de TX alcanzado|TX limit reached|Limite d’émission atteinte|Sendegrenze erreicht
La radio no entró en modo de ajuste|The radio did not enter tuning mode|La radio n’est pas entrée en mode d’accord|Das Funkgerät ist nicht in den Abstimmmodus gewechselt
La radio no confirmó la sintonía|The radio did not confirm the tuning|La radio n’a pas confirmé l’accord|Das Funkgerät hat die Abstimmung nicht bestätigt
La radio seguía en TX: parada reintentada|The radio was still in TX: stop retried|La radio était encore en émission : arrêt relancé|Das Funkgerät sendete noch: Stopp wiederholt
Cierre del agente|Agent closing|Fermeture de l’agent|Agent wird geschlossen
Parada por el operador|Stopped by the operator|Arrêt par l’opérateur|Vom Bediener gestoppt
Motivo no indicado|Reason not given|Motif non indiqué|Grund nicht angegeben
Libro QSO|QSO book|Carnet QSO|QSO-Buch
Libro de QSO|QSO book|Carnet de QSO|QSO-Buch
Los datos de QRZ.com y de LoTW se guardan solo en el agente. Nada se sube sin que pulses el botón.|QRZ.com and LoTW data are kept only at the agent. Nothing is uploaded unless you press the button.|Les données QRZ.com et LoTW restent uniquement sur l’agent. Rien n’est envoyé sans que vous appuyiez sur le bouton.|QRZ.com- und LoTW-Daten bleiben nur im Agenten. Ohne Tastendruck wird nichts hochgeladen.
RST enviado|RST sent|RST envoyé|RST gesendet
RST recibido|RST received|RST reçu|RST empfangen
Locator del corresponsal|Other station locator|Locator du correspondant|Locator der Gegenstation
Usar frecuencia y modo de la radio|Use the radio's frequency and mode|Utiliser la fréquence et le mode de la radio|Frequenz und Modus des Funkgeräts übernehmen
Consultar QRZ.com|Look up on QRZ.com|Consulter QRZ.com|Auf QRZ.com abfragen
Guardar QSO|Save QSO|Enregistrer le QSO|QSO speichern
Sin contactos todavía.|No contacts yet.|Aucun contact pour l’instant.|Noch keine Kontakte.
Últimos contactos|Latest contacts|Derniers contacts|Letzte Kontakte
ADIF y LoTW|ADIF and LoTW|ADIF et LoTW|ADIF und LoTW
Importar ADIF|Import ADIF|Importer ADIF|ADIF importieren
Exportar ADIF|Export ADIF|Exporter ADIF|ADIF exportieren
Subir a LoTW con TQSL|Upload to LoTW with TQSL|Envoyer vers LoTW avec TQSL|Mit TQSL zu LoTW hochladen
La consulta QRZ.com está desactivada: se activa en el agente con tus credenciales.|QRZ.com lookup is off: enable it at the agent with your credentials.|La consultation QRZ.com est désactivée : activez-la sur l’agent avec vos identifiants.|Die QRZ.com-Abfrage ist aus: im Agenten mit deinen Zugangsdaten aktivieren.
Pendientes de subir a LoTW: {0}|Pending upload to LoTW: {0}|En attente d’envoi vers LoTW : {0}|Ausstehender LoTW-Upload: {0}
Subida a LoTW: pendiente de fuente. Se activa en el agente con la ruta de TQSL y sus argumentos.|LoTW upload: pending a source. Enable it at the agent with the TQSL path and its arguments.|Envoi LoTW : en attente de source. Activez-le sur l’agent avec le chemin de TQSL et ses arguments.|LoTW-Upload: Quelle ausstehend. Im Agenten mit TQSL-Pfad und Argumenten aktivieren.
Contactos: {0}. DXCC: {1}. WAS: {2}/{3}. Locators: {4}. POTA: {5}.|Contacts: {0}. DXCC: {1}. WAS: {2}/{3}. Locators: {4}. POTA: {5}.|Contacts : {0}. DXCC : {1}. WAS : {2}/{3}. Locators : {4}. POTA : {5}.|Kontakte: {0}. DXCC: {1}. WAS: {2}/{3}. Locators: {4}. POTA: {5}.
QSO guardado.|QSO saved.|QSO enregistré.|QSO gespeichert.
QSO guardado. Repetido: ya contactado en esta banda y modo.|QSO saved. Duplicate: already worked on this band and mode.|QSO enregistré. Doublon : déjà contacté sur cette bande et ce mode.|QSO gespeichert. Doppelt: auf diesem Band und in diesem Modus bereits gearbeitet.
ADIF importado: {0} nuevos, {1} ya estaban.|ADIF imported: {0} new, {1} already present.|ADIF importé : {0} nouveaux, {1} déjà présents.|ADIF importiert: {0} neu, {1} bereits vorhanden.
TQSL ha terminado correctamente: {0} QSO.|TQSL finished successfully: {0} QSOs.|TQSL s’est terminé correctement : {0} QSO.|TQSL erfolgreich beendet: {0} QSOs.
¿Subir a LoTW los contactos pendientes con tu TQSL local? TQSL gestiona tu certificado y su contraseña; esta consola no los ve.|Upload the pending contacts to LoTW with your local TQSL? TQSL handles your certificate and its password; this console never sees them.|Envoyer les contacts en attente vers LoTW avec votre TQSL local ? TQSL gère votre certificat et son mot de passe ; cette console ne les voit jamais.|Ausstehende Kontakte mit deinem lokalen TQSL zu LoTW hochladen? TQSL verwaltet dein Zertifikat und dessen Passwort; diese Konsole sieht sie nie.
Solo el propietario.|Owner only.|Réservé au propriétaire.|Nur für den Besitzer.
Cuerpo no válido.|Invalid request body.|Corps de requête non valide.|Ungültiger Anfragetext.
Error interno.|Internal error.|Erreur interne.|Interner Fehler.
Fecha UTC no válida.|Invalid UTC date.|Date UTC non valide.|Ungültiges UTC-Datum.
Frecuencia no válida (MHz).|Invalid frequency (MHz).|Fréquence non valide (MHz).|Ungültige Frequenz (MHz).
Modo no válido.|Invalid mode.|Mode non valide.|Ungültiger Modus.
Control RST no válido.|Invalid RST report.|Report RST non valide.|Ungültiger RST-Rapport.
Las notas solo admiten ASCII (200 caracteres).|Notes accept ASCII only (200 characters).|Les notes n’acceptent que l’ASCII (200 caractères).|Notizen erlauben nur ASCII (200 Zeichen).
Texto no válido.|Invalid text.|Texte non valide.|Ungültiger Text.
Locator no válido.|Invalid locator.|Locator non valide.|Ungültiger Locator.
El libro de QSO esta lleno.|The QSO book is full.|Le carnet de QSO est plein.|Das QSO-Buch ist voll.
Falta el texto ADIF.|The ADIF text is missing.|Le texte ADIF est manquant.|Der ADIF-Text fehlt.
ADIF demasiado grande.|ADIF file too large.|Fichier ADIF trop volumineux.|ADIF-Datei zu groß.
ADIF solo admite ASCII.|ADIF accepts ASCII only.|ADIF n’accepte que l’ASCII.|ADIF erlaubt nur ASCII.
Texto sobrante tras el último registro.|Extra text after the last record.|Texte superflu après le dernier enregistrement.|Überschüssiger Text nach dem letzten Datensatz.
Texto suelto entre campos.|Loose text between fields.|Texte isolé entre les champs.|Loser Text zwischen den Feldern.
Etiqueta truncada.|Truncated tag.|Balise tronquée.|Abgeschnittenes Tag.
Cabecera fuera de sitio.|Header out of place.|En-tête mal placé.|Kopfbereich an falscher Stelle.
Registro vacío.|Empty record.|Enregistrement vide.|Leerer Datensatz.
Demasiados registros.|Too many records.|Trop d’enregistrements.|Zu viele Datensätze.
Etiqueta ADIF no admitida: {0}|Unsupported ADIF tag: {0}|Balise ADIF non prise en charge : {0}|Nicht unterstütztes ADIF-Tag: {0}
Demasiados campos en un registro.|Too many fields in one record.|Trop de champs dans un enregistrement.|Zu viele Felder in einem Datensatz.
Campo truncado: {0}|Truncated field: {0}|Champ tronqué : {0}|Abgeschnittenes Feld: {0}
Campo duplicado: {0}|Duplicate field: {0}|Champ en double : {0}|Doppeltes Feld: {0}
Registro {0}: falta {1}.|Record {0}: {1} is missing.|Enregistrement {0} : {1} manque.|Datensatz {0}: {1} fehlt.
Registro {0}: fecha u hora no válidas.|Record {0}: invalid date or time.|Enregistrement {0} : date ou heure non valide.|Datensatz {0}: ungültiges Datum oder ungültige Uhrzeit.
Falta <EOR> en el último registro.|<EOR> is missing in the last record.|<EOR> manque dans le dernier enregistrement.|<EOR> fehlt im letzten Datensatz.
El ADIF no contiene contactos.|The ADIF file contains no contacts.|Le fichier ADIF ne contient aucun contact.|Die ADIF-Datei enthält keine Kontakte.
QRZ.com ha devuelto una respuesta no válida.|QRZ.com returned an invalid reply.|QRZ.com a renvoyé une réponse non valide.|QRZ.com hat eine ungültige Antwort geliefert.
Solo se permite HTTPS.|Only HTTPS is allowed.|Seul HTTPS est autorisé.|Nur HTTPS ist erlaubt.
No se puede contactar con QRZ.com.|Cannot reach QRZ.com.|Impossible de joindre QRZ.com.|QRZ.com ist nicht erreichbar.
QRZ.com no ha respondido a tiempo.|QRZ.com did not answer in time.|QRZ.com n’a pas répondu à temps.|QRZ.com hat nicht rechtzeitig geantwortet.
QRZ.com ha rechazado las credenciales.|QRZ.com rejected the credentials.|QRZ.com a refusé les identifiants.|QRZ.com hat die Zugangsdaten abgelehnt.
Indicativo no encontrado en QRZ.com.|Callsign not found on QRZ.com.|Indicatif introuvable sur QRZ.com.|Rufzeichen auf QRZ.com nicht gefunden.
QRZ.com ha devuelto un error.|QRZ.com returned an error.|QRZ.com a renvoyé une erreur.|QRZ.com hat einen Fehler gemeldet.
La consulta QRZ.com está desactivada (acción explicita del operador).|QRZ.com lookup is disabled (explicit operator action).|La consultation QRZ.com est désactivée (action explicite de l’opérateur).|Die QRZ.com-Abfrage ist deaktiviert (ausdrückliche Aktion des Operators).
Demasiadas consultas.|Too many lookups.|Trop de consultations.|Zu viele Abfragen.
No se puede ejecutar TQSL.|Cannot run TQSL.|Impossible d’exécuter TQSL.|TQSL kann nicht ausgeführt werden.
La subida a LoTW está desactivada: configura TQSL y sus argumentos en el agente (pendiente de fuente).|LoTW upload is disabled: configure TQSL and its arguments at the agent (pending a source).|L’envoi vers LoTW est désactivé : configurez TQSL et ses arguments sur l’agent (en attente de source).|Der LoTW-Upload ist deaktiviert: TQSL und seine Argumente im Agenten konfigurieren (Quelle ausstehend).
Confirma la subida a LoTW.|Confirm the LoTW upload.|Confirmez l’envoi vers LoTW.|LoTW-Upload bestätigen.
Ya hay una subida a LoTW en curso.|A LoTW upload is already running.|Un envoi vers LoTW est déjà en cours.|Ein LoTW-Upload läuft bereits.
No hay contactos pendientes de subir.|No contacts are pending upload.|Aucun contact en attente d’envoi.|Keine Kontakte zum Hochladen ausstehend.
TQSL no ha terminado a tiempo.|TQSL did not finish in time.|TQSL ne s’est pas terminé à temps.|TQSL wurde nicht rechtzeitig beendet.
TQSL ha terminado con error.|TQSL finished with an error.|TQSL s’est terminé avec une erreur.|TQSL wurde mit einem Fehler beendet.
`.trim().split("\n").map(line => line.split("|")));
  entries.push(...`
RTTY/PSK31|RTTY/PSK31|RTTY/PSK31|RTTY/PSK31
RTTY y PSK31 (solo recepción)|RTTY and PSK31 (receive only)|RTTY et PSK31 (réception seule)|RTTY und PSK31 (nur Empfang)
Decodifica en este navegador el audio de recepción de la radio. Nunca transmite.|Decodes the radio receive audio in this browser. It never transmits.|Décode dans ce navigateur l’audio de réception de la radio. Ne transmet jamais.|Dekodiert den Empfangston des Funkgeräts in diesem Browser. Sendet niemals.
Activar decodificador|Start decoder|Activer le décodeur|Dekoder starten
Detener decodificador|Stop decoder|Arrêter le décodeur|Dekoder stoppen
Borrar texto decodificado|Clear decoded text|Effacer le texte décodé|Dekodierten Text löschen
Texto decodificado|Decoded text|Texte décodé|Dekodierter Text
Modo digital|Digital mode|Mode numérique|Digitalmodus
Frecuencia de portadora (Hz)|Carrier frequency (Hz)|Fréquence porteuse (Hz)|Trägerfrequenz (Hz)
Frecuencia de marca (Hz)|Mark frequency (Hz)|Fréquence de marque (Hz)|Markenfrequenz (Hz)
Velocidad RTTY (baudios)|RTTY speed (baud)|Vitesse RTTY (bauds)|RTTY-Geschwindigkeit (Baud)
Desplazamiento entre marca y espacio (Hz)|Shift between mark and space (Hz)|Décalage entre marque et espace (Hz)|Hub zwischen Mark und Space (Hz)
Bits de parada|Stop bits|Bits d’arrêt|Stoppbits
Polaridad RTTY|RTTY polarity|Polarité RTTY|RTTY-Polarität
Polaridad normal|Normal polarity|Polarité normale|Normale Polarität
Polaridad invertida|Reversed polarity|Polarité inversée|Invertierte Polarität
Cargar preset RTTY: valor habitual, pendiente de cita|Load RTTY preset: usual value, citation pending|Charger le préréglage RTTY : valeur habituelle, citation en attente|RTTY-Voreinstellung laden: üblicher Wert, Quelle ausstehend
Decodificador apagado.|Decoder off.|Décodeur arrêté.|Dekoder aus.
Activa el audio de la radio para decodificar.|Turn on the radio audio to decode.|Activez l’audio de la radio pour décoder.|Schalte den Ton des Funkgeräts ein, um zu dekodieren.
Escuchando: sin señal digital detectada.|Listening: no digital signal detected.|À l’écoute : aucun signal numérique détecté.|Hört zu: kein Digitalsignal erkannt.
Señal digital detectada.|Digital signal detected.|Signal numérique détecté.|Digitalsignal erkannt.
No se pudieron cargar las tablas de códigos.|The code tables could not be loaded.|Les tables de codes n’ont pas pu être chargées.|Die Codetabellen konnten nicht geladen werden.
Introduce la velocidad en baudios (mayor que 0).|Enter the speed in baud (greater than 0).|Saisissez la vitesse en bauds (supérieure à 0).|Geschwindigkeit in Baud eingeben (größer als 0).
La velocidad es demasiado alta para el audio recibido.|The speed is too high for the received audio.|La vitesse est trop élevée pour l’audio reçu.|Die Geschwindigkeit ist für den empfangenen Ton zu hoch.
Introduce el desplazamiento en Hz (mayor que 0).|Enter the shift in Hz (greater than 0).|Saisissez le décalage en Hz (supérieur à 0).|Hub in Hz eingeben (größer als 0).
Introduce la frecuencia de marca en Hz.|Enter the mark frequency in Hz.|Saisissez la fréquence de marque en Hz.|Markenfrequenz in Hz eingeben.
Marca y espacio deben quedar dentro de la banda de audio recibida.|Mark and space must fall inside the received audio band.|La marque et l’espace doivent rester dans la bande audio reçue.|Mark und Space müssen im empfangenen Audiobereich liegen.
Los bits de parada deben estar entre 1 y 2.|Stop bits must be between 1 and 2.|Les bits d’arrêt doivent être compris entre 1 et 2.|Stoppbits müssen zwischen 1 und 2 liegen.
Elige polaridad normal o invertida.|Choose normal or reversed polarity.|Choisissez la polarité normale ou inversée.|Normale oder invertierte Polarität wählen.
Introduce la frecuencia de portadora en Hz.|Enter the carrier frequency in Hz.|Saisissez la fréquence porteuse en Hz.|Trägerfrequenz in Hz eingeben.
Ajustes no válidos.|Invalid settings.|Réglages non valides.|Ungültige Einstellungen.
Cluster DX|DX cluster|Cluster DX|DX-Cluster
Spots del cluster DX|DX cluster spots|Spots du cluster DX|DX-Cluster-Spots
Avisar de spots necesarios|Alert on needed spots|Alerter pour les spots nécessaires|Bei benötigten Spots warnen
Spot necesario en el cluster DX.|Needed spot on the DX cluster.|Spot nécessaire sur le cluster DX.|Benötigter Spot im DX-Cluster.
Cluster DX desactivado en el agente.|DX cluster is off at the agent.|Le cluster DX est désactivé sur l’agent.|DX-Cluster ist am Agent deaktiviert.
Cluster DX sin conexión. Reintentando.|DX cluster not connected. Retrying.|Cluster DX non connecté. Nouvelle tentative.|DX-Cluster nicht verbunden. Neuer Versuch.
Cluster DX conectado.|DX cluster connected.|Cluster DX connecté.|DX-Cluster verbunden.
Cluster DX conectado. Sin registro en el agente: no se marca nuevo ni trabajado.|DX cluster connected. No log at the agent: spots are not marked new or worked.|Cluster DX connecté. Pas de journal sur l’agent : les spots ne sont pas marqués nouveau ou travaillé.|DX-Cluster verbunden. Kein Log am Agent: Spots werden nicht als neu oder gearbeitet markiert.
Sin spots todavía.|No spots yet.|Aucun spot pour l’instant.|Noch keine Spots.
Nuevo|New|Nouveau|Neu
Trabajado|Worked|Travaillé|Gearbeitet
Sin registro|No log|Pas de journal|Kein Log
FT8 (solo recepcion)|FT8 (receive only)|FT8 (réception seule)|FT8 (nur Empfang)
El agente decodifica en ranuras de 15 s el audio de recepción de la radio. Nunca transmite ni responde por si solo.|The agent decodes the radio receive audio in 15 s slots. It never transmits or replies by itself.|L’agent décode l’audio de réception de la radio par créneaux de 15 s. Il ne transmet ni ne répond jamais seul.|Der Agent dekodiert den Empfangston des Funkgeräts in 15-s-Slots. Er sendet und antwortet niemals selbstständig.
Activar FT8|Start FT8|Activer FT8|FT8 starten
Detener FT8|Stop FT8|Arrêter FT8|FT8 stoppen
FT8 apagado.|FT8 off.|FT8 désactivé.|FT8 aus.
FT8 activo: esperando la primera ranura completa de 15 s.|FT8 on: waiting for the first complete 15 s slot.|FT8 actif : en attente du premier créneau complet de 15 s.|FT8 an: warte auf den ersten vollständigen 15-s-Slot.
FT8 activo: escuchando.|FT8 on: listening.|FT8 actif : à l’écoute.|FT8 an: hört zu.
FT8 no disponible: el agente no tiene audio de recepción.|FT8 not available: the agent has no receive audio.|FT8 indisponible : l’agent n’a pas d’audio de réception.|FT8 nicht verfügbar: Der Agent hat keinen Empfangston.
Ranuras decodificadas:|Slots decoded:|Créneaux décodés :|Dekodierte Slots:
Ranuras descartadas:|Slots dropped:|Créneaux abandonnés :|Verworfene Slots:
FT4: todavia no disponible.|FT4: not available yet.|FT4 : pas encore disponible.|FT4: noch nicht verfügbar.
Sin decodificaciones FT8 todavia.|No FT8 decodes yet.|Aucun décodage FT8 pour l’instant.|Noch keine FT8-Dekodierungen.
Modos digitales más usados|Most used digital modes|Modes numériques les plus utilisés|Meistgenutzte digitale Betriebsarten
Sin decodificaciones FT8 todavía.|No FT8 decodes yet.|Aucun décodage FT8 pour l’instant.|Noch keine FT8-Dekodierungen.
Sin decodificaciones FT4 todavía.|No FT4 decodes yet.|Aucun décodage FT4 pour l’instant.|Noch keine FT4-Dekodierungen.
Activar FT4|Start FT4|Activer FT4|FT4 starten
Detener FT4|Stop FT4|Arrêter FT4|FT4 stoppen
FT4 apagado.|FT4 off.|FT4 désactivé.|FT4 aus.
FT4 activo: escuchando.|FT4 on: listening.|FT4 actif : à l’écoute.|FT4 an: hört zu.
FT4 activo: esperando la primera ranura completa de 7.5 s.|FT4 on: waiting for the first complete 7.5 s slot.|FT4 actif : en attente du premier créneau complet de 7,5 s.|FT4 an: warte auf den ersten vollständigen 7,5-s-Slot.
Sin decodificaciones FT2 todavía.|No FT2 decodes yet.|Aucun décodage FT2 pour l’instant.|Noch keine FT2-Dekodierungen.
Activar FT2|Start FT2|Activer FT2|FT2 starten
Detener FT2|Stop FT2|Arrêter FT2|FT2 stoppen
FT2 apagado.|FT2 off.|FT2 désactivé.|FT2 aus.
FT2 activo: escuchando.|FT2 on: listening.|FT2 actif : à l’écoute.|FT2 an: hört zu.
FT2 activo: esperando la primera ranura completa de 3.75 s.|FT2 on: waiting for the first complete 3.75 s slot.|FT2 actif : en attente du premier créneau complet de 3,75 s.|FT2 an: warte auf den ersten vollständigen 3,75-s-Slot.
Sin decodificaciones WSPR todavía.|No WSPR decodes yet.|Aucun décodage WSPR pour l’instant.|Noch keine WSPR-Dekodierungen.
Activar WSPR|Start WSPR|Activer WSPR|WSPR starten
Detener WSPR|Stop WSPR|Arrêter WSPR|WSPR stoppen
WSPR apagado.|WSPR off.|WSPR désactivé.|WSPR aus.
WSPR activo: escuchando.|WSPR on: listening.|WSPR actif : à l’écoute.|WSPR an: hört zu.
WSPR activo: esperando la primera ranura completa de 120 s.|WSPR on: waiting for the first complete 120 s slot.|WSPR actif : en attente du premier créneau complet de 120 s.|WSPR an: warte auf den ersten vollständigen 120-s-Slot.
Aviso: el reloj del PC de la estación probablemente está desajustado (la mediana del DT absoluto supera 1 s). Sincronizalo con un servidor de hora; el decodificador no corrige el DT ni el reloj.|Warning: the station PC clock is probably off (the median absolute DT is above 1 s). Synchronize it with a time server; the decoder does not correct DT or the clock.|Avertissement : l’horloge du PC de la station est probablement décalée (la médiane du DT absolu dépasse 1 s). Synchronisez-la avec un serveur de temps ; le décodeur ne corrige ni le DT ni l’horloge.|Warnung: Die Uhr des Stations-PCs geht wahrscheinlich falsch (der mittlere absolute DT liegt über 1 s). Mit einem Zeitserver synchronisieren; der Dekoder korrigiert weder DT noch die Uhr.
UTC|UTC|UTC|UTC
SNR (dB)|SNR (dB)|SNR (dB)|SNR (dB)
DT (s)|DT (s)|DT (s)|DT (s)
Audio (Hz)|Audio (Hz)|Audio (Hz)|Audio (Hz)
Mensaje|Message|Message|Nachricht
Transmitir en la próxima ventana|Transmit in the next window|Émettre dans la prochaine fenêtre|Im nächsten Zeitfenster senden
Mensaje FT8 no válido|Invalid FT8 message|Message FT8 non valide|Ungültige FT8-Nachricht
Ventana|Window|Fenêtre|Zeitfenster
Par|Even|Paire|Gerade
Impar|Odd|Impaire|Ungerade
Transmisión programada para la próxima ventana.|Transmission scheduled for the next window.|Émission programmée pour la prochaine fenêtre.|Sendung für das nächste Zeitfenster geplant.
Estado no válido.|Invalid state.|État non valide.|Ungültiger Zustand.
Audio de recepción no disponible.|Receive audio not available.|Audio de réception indisponible.|Empfangston nicht verfügbar.
Menú|Menu|Menu|Menü
Activar audio|Turn on audio|Activer l’audio|Audio einschalten
Frecuencia y estado de la radio|Radio frequency and state|Fréquence et état de la radio|Frequenz und Zustand des Funkgeräts
Motivo: el CW remoto está desactivado en el agente.|Reason: remote CW is disabled at the agent.|Motif : le CW distant est désactivé sur l’agent.|Grund: Remote-CW ist am Agenten deaktiviert.
Motivo: ya se esta enviando CW. Usa Parar CW.|Reason: CW is already being sent. Use Stop CW.|Motif : du CW est déjà en cours d’envoi. Utilisez Arrêter CW.|Grund: CW wird bereits gesendet. CW stoppen verwenden.
Motivo: la TX está desactivada en la estación.|Reason: TX is off at the station.|Motif : la TX est désactivée à la station.|Grund: TX ist an der Station ausgeschaltet.
Motivo: el panel está bloqueado.|Reason: the panel is locked.|Motif : le panneau est verrouillé.|Grund: das Bedienfeld ist gesperrt.
Motivo: la radio está transmitiendo o sintonizando.|Reason: the radio is transmitting or tuning.|Motif : la radio émet ou règle l’accord.|Grund: das Funkgerät sendet oder stimmt ab.
Motivo: sin conexión con la radio o con el control de otro operador.|Reason: no connection to the radio, or another operator has control.|Motif : pas de connexion à la radio, ou un autre opérateur a le contrôle.|Grund: keine Verbindung zum Funkgerät oder ein anderer Operator hat die Kontrolle.
El backend Hamlib del modelo no declara lectura y escritura de split: pendiente de fuente.|The model's Hamlib backend does not declare split read and write: pending source.|Le backend Hamlib du modèle ne déclare pas la lecture et l’écriture du split : source en attente.|Das Hamlib-Backend des Modells deklariert kein Lesen und Schreiben von Split: Quelle ausstehend.
El backend Hamlib del modelo no declara el nivel STRENGTH: pendiente de fuente.|The model's Hamlib backend does not declare the STRENGTH level: pending source.|Le backend Hamlib du modèle ne déclare pas le niveau STRENGTH : source en attente.|Das Hamlib-Backend des Modells deklariert den Pegel STRENGTH nicht: Quelle ausstehend.
El backend Hamlib del modelo no declara los tres medidores PO, ROE y ALC: pendiente de fuente.|The model's Hamlib backend does not declare all three PO, SWR and ALC meters: pending source.|Le backend Hamlib du modèle ne déclare pas les trois mesures PO, ROS et ALC : source en attente.|Das Hamlib-Backend des Modells deklariert nicht alle drei Messwerte PO, SWR und ALC: Quelle ausstehend.
El backend Hamlib del modelo no declara la operación TUNE: pendiente de fuente.|The model's Hamlib backend does not declare the TUNE operation: pending source.|Le backend Hamlib du modèle ne déclare pas l’opération TUNE : source en attente.|Das Hamlib-Backend des Modells deklariert die Operation TUNE nicht: Quelle ausstehend.
El backend Hamlib del modelo no declara todos los ajustes PREAMP, ATT, AGC, NB y NR: pendiente de fuente.|The model's Hamlib backend does not declare all the PREAMP, ATT, AGC, NB and NR settings: pending source.|Le backend Hamlib du modèle ne déclare pas tous les réglages PREAMP, ATT, AGC, NB et NR : source en attente.|Das Hamlib-Backend des Modells deklariert nicht alle Einstellungen PREAMP, ATT, AGC, NB und NR: Quelle ausstehend.
Backend Hamlib con split completo, pero beta o sin prueba física.|Hamlib backend with full split, but beta or without a physical test.|Backend Hamlib avec split complet, mais bêta ou sans essai physique.|Hamlib-Backend mit vollständigem Split, aber Beta oder ohne physischen Test.
Backend Hamlib con PO, ROE y ALC, pero beta o sin prueba física.|Hamlib backend with PO, SWR and ALC, but beta or without a physical test.|Backend Hamlib avec PO, ROS et ALC, mais bêta ou sans essai physique.|Hamlib-Backend mit PO, SWR und ALC, aber Beta oder ohne physischen Test.
Backend Hamlib con TUNE, pero beta o sin prueba física; siempre explicito, con límite de tiempo y corte por ROE.|Hamlib backend with TUNE, but beta or without a physical test; always explicit, time-limited and cut by SWR.|Backend Hamlib avec TUNE, mais bêta ou sans essai physique ; toujours explicite, limité dans le temps et coupé par le ROS.|Hamlib-Backend mit TUNE, aber Beta oder ohne physischen Test; immer ausdrücklich, zeitbegrenzt und per SWR abgeschaltet.
Backend Hamlib con todos los ajustes, pero beta o sin prueba física.|Hamlib backend with all settings, but beta or without a physical test.|Backend Hamlib avec tous les réglages, mais bêta ou sans essai physique.|Hamlib-Backend mit allen Einstellungen, aber Beta oder ohne physischen Test.
Reducción de ganancia|Gain reduction|Réduction de gain|Verstärkungsreduktion
Procesador de voz|Speech processor|Processeur de voix|Sprachprozessor
Umbral del compresor|Compressor threshold|Seuil du compresseur|Kompressor-Schwelle
Relación del compresor|Compressor ratio|Rapport du compresseur|Kompressor-Verhältnis
Realce de presencia|Presence boost|Renfort de présence|Präsenzanhebung
Armar VOX|Arm VOX|Armer le VOX|VOX scharfschalten
VOX ARMADO|VOX ARMED|VOX ARMÉ|VOX SCHARF
Umbral de VOX|VOX threshold|Seuil du VOX|VOX-Schwelle
Retención de VOX|VOX hold time|Maintien du VOX|VOX-Haltezeit
El procesador de voz y VOX solo actúan sobre el audio de este navegador. VOX nunca se guarda y transmite por la misma vía que PTT.|The speech processor and VOX only act on this browser's audio. VOX is never saved and transmits through the same path as PTT.|Le processeur de voix et le VOX n'agissent que sur l'audio de ce navigateur. Le VOX n'est jamais enregistré et émet par la même voie que le PTT.|Sprachprozessor und VOX wirken nur auf den Ton dieses Browsers. VOX wird nie gespeichert und sendet über denselben Weg wie PTT.
VOX desactivado: el agente cortó la transmisión.|VOX disarmed: the agent cut the transmission.|VOX désarmé : l'agent a coupé l'émission.|VOX deaktiviert: der Agent hat die Übertragung beendet.
VOX desactivado: el agente rechazó la transmisión.|VOX disarmed: the agent refused the transmission.|VOX désarmé : l'agent a refusé l'émission.|VOX deaktiviert: der Agent hat die Übertragung abgelehnt.
VOX desactivado: has pulsado PTT.|VOX disarmed: you pressed PTT.|VOX désarmé : vous avez appuyé sur PTT.|VOX deaktiviert: PTT wurde gedrückt.
VOX desactivado: la página dejó de estar visible.|VOX disarmed: the page is no longer visible.|VOX désarmé : la page n'est plus visible.|VOX deaktiviert: die Seite ist nicht mehr sichtbar.
VOX desactivado: se perdió el control o el enlace.|VOX disarmed: control or the link was lost.|VOX désarmé : le contrôle ou la liaison a été perdu.|VOX deaktiviert: Kontrolle oder Verbindung verloren.
VOX desactivado: el panel está bloqueado.|VOX disarmed: the panel is locked.|VOX désarmé : le panneau est verrouillé.|VOX deaktiviert: das Bedienfeld ist gesperrt.
VOX desactivado: se cortó la transmisión.|VOX disarmed: the transmission was released.|VOX désarmé : l'émission a été coupée.|VOX deaktiviert: die Übertragung wurde beendet.
Activa el audio para usar VOX.|Turn on audio to use VOX.|Activez l'audio pour utiliser le VOX.|Schalte den Ton ein, um VOX zu nutzen.
VOX no disponible: no tienes permiso de transmisión o el control.|VOX unavailable: you have no transmit permission or no control.|VOX indisponible : vous n'avez ni l'autorisation d'émettre ni le contrôle.|VOX nicht verfügbar: keine Sendeberechtigung oder keine Kontrolle.
Estación remota|Remote station|Station distante|Fernstation
Estado de los servicios|Service status|État des services|Dienststatus
Secciones de la estación|Station sections|Sections de la station|Stationsbereiche
Estado en directo|Live status|État en direct|Live-Status
Entrar con otra cuenta|Sign in with another account|Se connecter avec un autre compte|Mit einem anderen Konto anmelden
Elige una radio para ver sus ajustes.|Choose a radio to see its settings.|Choisissez une radio pour voir ses réglages.|Wähle ein Funkgerät, um seine Einstellungen zu sehen.
Equipo y conexión|Radio and connection|Équipement et connexion|Gerät und Verbindung
Prueba completa|Full test|Test complet|Vollständiger Test
Guarda primero la conexión. Después podrás activar la transmisión y pasar la prueba.|Save the connection first. Then you can enable transmission and run the test.|Enregistrez d'abord la connexion. Vous pourrez ensuite activer l'émission et lancer le test.|Speichere zuerst die Verbindung. Danach kannst du das Senden aktivieren und den Test starten.
Los cambios se aplican al reiniciar el agente. Las radios nuevas necesitan permisos en Operadores.|Changes apply when the agent restarts. New radios need permissions in Operators.|Les changements s'appliquent au redémarrage de l'agent. Les nouvelles radios nécessitent des autorisations dans Opérateurs.|Änderungen gelten nach dem Neustart des Agenten. Neue Funkgeräte brauchen Berechtigungen unter Operatoren.
Permitir CW remota: los operadores con permiso de transmitir pueden enviar texto en CW. Se aplica al pulsar Activar TX.|Allow remote CW: operators allowed to transmit can send CW text. Applied when you press Enable TX.|Autoriser la CW à distance : les opérateurs autorisés à émettre peuvent envoyer du texte en CW. S'applique en cliquant sur Activer l'émission.|Fern-CW erlauben: Operatoren mit Sendeberechtigung können CW-Text senden. Gilt nach Klick auf Senden aktivieren.
Sin cambios: la conexión ya estaba guardada así y la TX queda como estaba.|No changes: the connection was already saved like this and TX stays as it was.|Aucun changement : la connexion était déjà enregistrée ainsi et l'émission reste telle quelle.|Keine Änderungen: Die Verbindung war bereits so gespeichert und das Senden bleibt unverändert.
Opciones de SDR|SDR options|Options SDR|SDR-Optionen
En recepción|Receiving|En réception|Empfang
Sintonizando|Tuning|Accord en cours|Abstimmung läuft
Señal|Signal|Signal|Signal
Muy alta|Very high|Très élevé|Sehr hoch
Potencia ajustada|Power setting|Puissance réglée|Eingestellte Leistung
Transmisión remota|Remote transmission|Émission à distance|Fernsenden
En uso por|In use by|Utilisée par|Benutzt von
Última transmisión|Last transmission|Dernière émission|Letzte Sendung
Prueba en marcha|Test running|Test en cours|Test läuft
Un operador|An operator|Un opérateur|Ein Operator
Nadie|Nobody|Personne|Niemand
Comprueba que la radio está en recepción y desbloquéala en Radios, Transmisión.|Check that the radio is receiving and unlock it in Radios, Transmission.|Vérifiez que la radio est en réception et débloquez-la dans Radios, Émission.|Prüfe, ob das Funkgerät empfängt, und entsperre es unter Funkgeräte, Senden.
ROE demasiado alta: la transmisión se ha cortado. Revisa la antena antes de volver a transmitir.|SWR too high: the transmission was cut. Check the antenna before transmitting again.|ROS trop élevé : l'émission a été coupée. Vérifiez l'antenne avant d'émettre à nouveau.|SWR zu hoch: Die Sendung wurde beendet. Prüfe die Antenne, bevor du erneut sendest.
La radio no responde. Comprueba que está encendida, el cable y el puerto.|The radio does not answer. Check that it is on, the cable and the port.|La radio ne répond pas. Vérifiez qu'elle est allumée, le câble et le port.|Das Funkgerät antwortet nicht. Prüfe, ob es eingeschaltet ist, sowie Kabel und Port.
Esperando a que la radio confirme que está en recepción.|Waiting for the radio to confirm that it is receiving.|En attente de la confirmation de réception par la radio.|Warten auf die Empfangsbestätigung des Funkgeräts.
Configurar conexión|Set up connection|Configurer la connexion|Verbindung einrichten
Todavía no hay ninguna radio en esta estación.|This station has no radios yet.|Cette station n'a pas encore de radio.|Diese Station hat noch kein Funkgerät.
Sin datos de la estación|No station data|Aucune donnée de la station|Keine Stationsdaten
Estación en marcha|Station running|Station en marche|Station läuft
Estación detenida|Station stopped|Station arrêtée|Station gestoppt
Red local abierta|Local network open|Réseau local ouvert|Lokales Netz offen
Red local cerrada|Local network closed|Réseau local fermé|Lokales Netz geschlossen
Sin relé|No relay|Sans relais|Kein Relais
Relé conectado|Relay connected|Relais connecté|Relais verbunden
Relé sin conexión|Relay offline|Relais hors ligne|Relais offline
Se actualiza cada segundo.|Updates every second.|Mise à jour chaque seconde.|Aktualisierung jede Sekunde.
No llegan datos de la estación. Se vuelve a intentar cada segundo.|No data from the station. Retrying every second.|Aucune donnée de la station. Nouvel essai chaque seconde.|Keine Daten von der Station. Neuer Versuch jede Sekunde.
Sin datos en directo.|No live data.|Pas de données en direct.|Keine Live-Daten.
Falta indicar el modelo y el puerto de esta radio.|This radio still needs a model and a port.|Il manque le modèle et le port de cette radio.|Modell und Port dieses Funkgeräts fehlen noch.
Reinicia el agente para empezar a usar esta radio.|Restart the agent to start using this radio.|Redémarrez l'agent pour utiliser cette radio.|Starte den Agenten neu, um dieses Funkgerät zu nutzen.
Sin configurar|Not set up|Non configurée|Nicht eingerichtet
Permisos en|Permissions at|Autorisations sur|Berechtigungen bei
Falta la conexión|Connection missing|Connexion manquante|Verbindung fehlt
Antena y amplificador compartidos|Shared antenna and amplifier|Antenne et amplificateur partagés|Gemeinsame Antenne und Endstufe
Activa antes la TX en la pestaña Transmisión.|Enable TX first in the Transmission tab.|Activez d'abord la TX dans l'onglet Émission.|Aktiviere zuerst TX im Tab Senden.
1. Qué modos se prueban|1. Which modes to test|1. Modes à tester|1. Zu testende Modi
2. Frecuencia y límites|2. Frequency and limits|2. Fréquence et limites|2. Frequenz und Grenzwerte
3. Confirma antes de transmitir|3. Confirm before transmitting|3. Confirmez avant d'émettre|3. Vor dem Senden bestätigen
Red y acceso|Network and access|Réseau et accès|Netz und Zugang
Activada|On|Activée|Ein
Desactivada|Off|Désactivée|Aus
Pendiente de aplicar|Waiting to be applied|En attente d'application|Noch nicht übernommen
completo|complete|complet|vollständig
con fallos|failed|avec erreurs|mit Fehlern
cancelado|cancelled|annulé|abgebrochen
interrumpido|interrupted|interrompu|unterbrochen
En transmisión|Transmitting|En émission|Sendet
Bloqueada|Locked|Bloquée|Gesperrt
Estado sin confirmar|Status not confirmed|État non confirmé|Status nicht bestätigt
{0}, ROE {1}|{0}, SWR {1}|{0}, ROS {1}|{0}, SWR {1}
Indica la potencia nominal de la radio en vatios (mayor que 0 y hasta 10000).|Enter the radio's rated power in watts (above 0 and up to 10000).|Indiquez la puissance nominale de la radio en watts (plus de 0 et jusqu'à 10000).|Gib die Nennleistung des Funkgeräts in Watt an (über 0 und bis 10000).
Esa reserva ya no existe.|That booking no longer exists.|Cette réservation n'existe plus.|Diese Reservierung gibt es nicht mehr.
Credenciales incorrectas o cuenta bloqueada.|Wrong credentials or locked account.|Identifiants incorrects ou compte bloqué.|Falsche Anmeldedaten oder gesperrtes Konto.
Hay otra comprobación en curso. Inténtalo de nuevo.|Another check is in progress. Try again.|Une autre vérification est en cours. Réessayez.|Eine andere Prüfung läuft. Versuche es erneut.
Entra con el PIN para gestionar cuentas locales.|Sign in with the PIN to manage local accounts.|Connectez-vous avec le PIN pour gérer les comptes locaux.|Melde dich mit der PIN an, um lokale Konten zu verwalten.
Revisa el nombre de usuario y la longitud de la contraseña.|Check the user name and the password length.|Vérifiez le nom d'utilisateur et la longueur du mot de passe.|Prüfe den Benutzernamen und die Länge des Passworts.
Ese nombre de usuario ya está registrado.|That user name is already registered.|Ce nom d'utilisateur est déjà enregistré.|Dieser Benutzername ist bereits vergeben.
La cuenta local no existe.|The local account does not exist.|Le compte local n'existe pas.|Das lokale Konto existiert nicht.
Abre el panel en localhost para usar el acceso federado.|Open the panel on localhost to use federated sign-in.|Ouvrez le panneau sur localhost pour utiliser l'accès fédéré.|Öffne das Panel über localhost, um die föderierte Anmeldung zu nutzen.
El proveedor de acceso federado no está configurado.|The federated sign-in provider is not set up.|Le fournisseur d'accès fédéré n'est pas configuré.|Der Anbieter für die föderierte Anmeldung ist nicht eingerichtet.
Activa el modo multioperador para publicar la estación.|Enable multi-operator mode to publish the station.|Activez le mode multi-opérateur pour publier la station.|Aktiviere den Mehrbenutzermodus, um die Station zu veröffentlichen.
No se pudo iniciar la estación HTTPS. Revisa la configuración y el estado del agente.|The HTTPS station could not start. Check the settings and the agent's status.|La station HTTPS n'a pas pu démarrer. Vérifiez la configuration et l'état de l'agent.|Die HTTPS-Station konnte nicht starten. Prüfe die Einstellungen und den Status des Agenten.
No se pudo verificar la conexión HTTPS con la clave del agente.|The HTTPS connection could not be verified with the agent's key.|La connexion HTTPS n'a pas pu être vérifiée avec la clé de l'agent.|Die HTTPS-Verbindung konnte nicht mit dem Schlüssel des Agenten geprüft werden.
Arranca el agente para consultar el estado o gestionar las altas.|Start the agent to see the status or manage enrolments.|Démarrez l'agent pour consulter l'état ou gérer les inscriptions.|Starte den Agenten, um den Status zu sehen oder Anmeldungen zu verwalten.
La petición de detener la estación no es válida.|The request to stop the station is not valid.|La demande d'arrêt de la station n'est pas valide.|Die Anfrage zum Stoppen der Station ist ungültig.
Esta versión no puede detener la estación desde la página.|This version cannot stop the station from the page.|Cette version ne peut pas arrêter la station depuis la page.|Diese Version kann die Station nicht über die Seite stoppen.
La configuración de radios requiere el modo multioperador.|Radio settings require multi-operator mode.|La configuration des radios nécessite le mode multi-opérateur.|Die Funkgeräteeinstellungen erfordern den Mehrbenutzermodus.
Quiero compartir informes con BricoHams (support@bricohams.org) para mejorar las pruebas. Se descarga una copia sin tu indicativo y se abre tu correo; tú decides si lo envías.|I want to share reports with BricoHams (support@bricohams.org) to improve the tests. A copy without your callsign is downloaded and your mail opens; you decide whether to send it.|Je veux partager des rapports avec BricoHams (support@bricohams.org) pour améliorer les tests. Une copie sans votre indicatif est téléchargée et votre messagerie s'ouvre ; vous décidez de l'envoyer.|Ich möchte Berichte mit BricoHams (support@bricohams.org) teilen, um die Tests zu verbessern. Eine Kopie ohne dein Rufzeichen wird heruntergeladen und dein E-Mail-Programm öffnet sich; du entscheidest, ob du sie sendest.
Configurar {0}|Set up {0}|Configurer {0}|{0} einrichten
Iniciar preflight de {0}|Start preflight of {0}|Démarrer le preflight de {0}|Preflight von {0} starten
Parar preflight de {0}|Stop preflight of {0}|Arrêter le preflight de {0}|Preflight von {0} stoppen
Compartir con BricoHams el informe {0}|Share report {0} with BricoHams|Partager le rapport {0} avec BricoHams|Bericht {0} mit BricoHams teilen
Validar informe {0}|Validate report {0}|Valider le rapport {0}|Bericht {0} bestätigen
Compartir|Share|Partager|Teilen
Se ha descargado el informe y abierto tu correo: adjunta el archivo y envíalo si quieres.|The report was downloaded and your mail opened: attach the file and send it if you want.|Le rapport a été téléchargé et votre messagerie ouverte : joignez le fichier et envoyez-le si vous le souhaitez.|Der Bericht wurde heruntergeladen und dein E-Mail-Programm geöffnet: Hänge die Datei an und sende sie, wenn du möchtest.
HTTPS activo en la red local.|HTTPS active on the local network.|HTTPS actif sur le réseau local.|HTTPS im lokalen Netz aktiv.
La estación está detenida.|The station is stopped.|La station est arrêtée.|Die Station ist gestoppt.
Inicia el servidor CAT de RigPlane en 127.0.0.1:4534 para probar la conexión.|Start the RigPlane CAT server on 127.0.0.1:4534 to test the connection.|Démarrez le serveur CAT de RigPlane sur 127.0.0.1:4534 pour tester la connexion.|Starte den CAT-Server von RigPlane auf 127.0.0.1:4534, um die Verbindung zu testen.
La prueba CAT local requiere 127.0.0.1 o localhost.|The local CAT test needs 127.0.0.1 or localhost.|Le test CAT local nécessite 127.0.0.1 ou localhost.|Der lokale CAT-Test erfordert 127.0.0.1 oder localhost.
Consultando frecuencia, modo y PTT…|Reading frequency, mode and PTT…|Lecture de la fréquence, du mode et du PTT…|Frequenz, Modus und PTT werden gelesen…
{0} Hz · {1} · PTT activo|{0} Hz · {1} · PTT on|{0} Hz · {1} · PTT actif|{0} Hz · {1} · PTT aktiv
{0} Hz · {1} · PTT inactivo|{0} Hz · {1} · PTT off|{0} Hz · {1} · PTT inactif|{0} Hz · {1} · PTT inaktiv
La (tr)uSDX lleva el audio de recepción y de transmisión por su propio cable USB a 115200 baudios: deja|The (tr)uSDX carries receive and transmit audio over its own USB cable at 115200 baud: leave|La (tr)uSDX transmet l'audio de réception et d'émission par son propre câble USB à 115200 bauds : laissez|Das (tr)uSDX überträgt Empfangs- und Sendeaudio über sein eigenes USB-Kabel mit 115200 Baud: lass
. No necesita tarjeta de sonido.|. It needs no sound card.|. Aucune carte son n'est nécessaire.| stehen. Es braucht keine Soundkarte.
Entradas detectadas. Selecciona la que lleva el audio RX de la radio.|Inputs found. Choose the one that carries the radio's RX audio.|Entrées détectées. Choisissez celle qui porte l'audio RX de la radio.|Eingänge gefunden. Wähle den mit dem RX-Audio des Funkgeräts.
No se detectaron entradas. Puedes indicar un dispositivo manualmente.|No inputs found. You can enter a device by hand.|Aucune entrée détectée. Vous pouvez indiquer un appareil à la main.|Keine Eingänge gefunden. Du kannst ein Gerät von Hand eingeben.
Puertos detectados. Elige el que usa CAT.|Ports found. Choose the one used for CAT.|Ports détectés. Choisissez celui utilisé pour le CAT.|Ports gefunden. Wähle den für CAT.
No se detectaron puertos CAT. Puedes introducir el puerto manualmente.|No CAT ports found. You can enter the port by hand.|Aucun port CAT détecté. Vous pouvez saisir le port à la main.|Keine CAT-Ports gefunden. Du kannst den Port von Hand eingeben.
Administrador local creado.|Local administrator created.|Administrateur local créé.|Lokaler Administrator erstellt.
Selecciona el modelo e indica el puerto CAT.|Choose the model and enter the CAT port.|Choisissez le modèle et indiquez le port CAT.|Wähle das Modell und gib den CAT-Port an.
Radio guardada. Reinicia el agente para aplicar la conexión.|Radio saved. Restart the agent to apply the connection.|Radio enregistrée. Redémarrez l'agent pour appliquer la connexion.|Funkgerät gespeichert. Starte den Agenten neu, um die Verbindung zu übernehmen.
Identidad federada vinculada.|Federated identity linked.|Identité fédérée liée.|Föderierte Identität verknüpft.
Abrir el panel en localhost|Open the panel on localhost|Ouvrir le panneau sur localhost|Panel über localhost öffnen
No se pudo escribir el registro de auditoría. Revisa los permisos y el espacio en disco.|The audit log could not be written. Check the permissions and the disk space.|Le journal d'audit n'a pas pu être écrit. Vérifiez les autorisations et l'espace disque.|Das Audit-Protokoll konnte nicht geschrieben werden. Prüfe Berechtigungen und Speicherplatz.
Introduce la dirección del servidor rigctld o compatible. En Icom puede ser el puente de wfview. Para un SDR, usa el puente CAT del software que lo controla.|Enter the address of the rigctld or compatible server. With Icom it can be the wfview bridge. For an SDR, use the CAT bridge of the software that controls it.|Saisissez l'adresse du serveur rigctld ou compatible. Avec Icom, ce peut être le pont de wfview. Pour un SDR, utilisez le pont CAT du logiciel qui le contrôle.|Gib die Adresse des rigctld- oder kompatiblen Servers ein. Bei Icom kann es die wfview-Brücke sein. Für ein SDR nutze die CAT-Brücke der steuernden Software.
Escanea el código con el cliente de RadiCodex y confirma el alta en esta página.|Scan the code with the RadiCodex client and confirm the enrolment on this page.|Scannez le code avec le client RadiCodex et confirmez l'inscription sur cette page.|Scanne den Code mit dem RadiCodex-Client und bestätige die Anmeldung auf dieser Seite.
La estación escucha en la red local. Comparte una invitación con cada operador para que su cliente compruebe la clave del agente.|The station listens on the local network. Share an invitation with each operator so that their client checks the agent's key.|La station écoute sur le réseau local. Partagez une invitation avec chaque opérateur pour que son client vérifie la clé de l'agent.|Die Station lauscht im lokalen Netz. Teile mit jedem Operator eine Einladung, damit sein Client den Schlüssel des Agenten prüft.
Añade una estación con la invitación de un operador. Al seleccionar una radio se abre la consola con sus permisos.|Add a station with an operator's invitation. Choosing a radio opens the console with their permissions.|Ajoutez une station avec l'invitation d'un opérateur. Choisir une radio ouvre la console avec ses autorisations.|Füge eine Station mit der Einladung eines Operators hinzu. Die Wahl eines Funkgeräts öffnet die Konsole mit dessen Berechtigungen.
Usa un nombre en minúsculas y una contraseña de al menos 15 caracteres.|Use a lower-case name and a password of at least 15 characters.|Utilisez un nom en minuscules et un mot de passe d'au moins 15 caractères.|Verwende einen Namen in Kleinbuchstaben und ein Passwort mit mindestens 15 Zeichen.
Preflight terminado sin fallos. Revisa el informe y pulsa Validar.|Preflight finished without failures. Check the report and press Validate.|Preflight terminé sans échec. Vérifiez le rapport et appuyez sur Valider.|Preflight ohne Fehler beendet. Prüfe den Bericht und drücke Bestätigen.
Preflight terminado con fallos o detenido. Revisa el informe.|Preflight finished with failures or stopped. Check the report.|Preflight terminé avec des échecs ou arrêté. Vérifiez le rapport.|Preflight mit Fehlern beendet oder gestoppt. Prüfe den Bericht.
Revisa el ID y el secreto de cliente de Google.|Check the Google client ID and secret.|Vérifiez l'ID et le secret client Google.|Prüfe Client-ID und Clientschlüssel von Google.
El ID de aplicación de Microsoft no es válido.|The Microsoft application ID is not valid.|L'ID d'application Microsoft n'est pas valide.|Die Microsoft-Anwendungs-ID ist ungültig.
La URL de inicio de sesión debe empezar por https://.|The sign-in URL must start with https://.|L'URL de connexion doit commencer par https://.|Die Anmelde-URL muss mit https:// beginnen.
Indica el ID de entidad del proveedor.|Enter the provider's entity ID.|Indiquez l'ID d'entité du fournisseur.|Gib die Entitäts-ID des Anbieters an.
El certificado no es válido. Debe ser X.509 con clave RSA de al menos 2048 bits.|The certificate is not valid. It must be X.509 with an RSA key of at least 2048 bits.|Le certificat n'est pas valide. Il doit être X.509 avec une clé RSA d'au moins 2048 bits.|Das Zertifikat ist ungültig. Es muss X.509 mit einem RSA-Schlüssel von mindestens 2048 Bit sein.
Configurado|Set up|Configuré|Eingerichtet
Configurado con variables del agente|Set up through the agent's variables|Configuré par les variables de l'agent|Über Variablen des Agenten eingerichtet
Entrar con SAML|Sign in with SAML|Se connecter avec SAML|Mit SAML anmelden
Entrar con Google, Microsoft o SAML|Sign in with Google, Microsoft or SAML|Se connecter avec Google, Microsoft ou SAML|Mit Google, Microsoft oder SAML anmelden
Sirve para que un administrador entre en este panel con su cuenta externa. Primero configura el proveedor y después vincula la cuenta. Hasta entonces no aparece el botón para entrar con ella.|Lets an administrator sign in to this panel with their external account. First set up the provider and then link the account. Until then, the button to sign in with it does not appear.|Permet à un administrateur de se connecter à ce panneau avec son compte externe. Configurez d'abord le fournisseur, puis associez le compte. Le bouton pour se connecter avec lui n'apparaît qu'ensuite.|Damit meldet sich ein Administrator mit seinem externen Konto in diesem Panel an. Richte zuerst den Anbieter ein und verknüpfe dann das Konto. Erst danach erscheint die Schaltfläche für die Anmeldung damit.
1. Configura el proveedor|1. Set up the provider|1. Configurez le fournisseur|1. Anbieter einrichten
Google (OAuth 2.0)|Google (OAuth 2.0)|Google (OAuth 2.0)|Google (OAuth 2.0)
Guía paso a paso, con todas las direcciones|Step-by-step guide, with every address|Guide pas à pas, avec toutes les adresses|Schritt-für-Schritt-Anleitung mit allen Adressen
Abre Google Auth Platform|Open Google Auth Platform|Ouvrez Google Auth Platform|Öffne Google Auth Platform
y elige o crea un proyecto. La primera vez, pulsa «Get started» y rellena los datos.|and choose or create a project. The first time, press "Get started" and fill in the details.|et choisissez ou créez un projet. La première fois, appuyez sur « Get started » et remplissez les données.|und wähle ein Projekt aus oder erstelle eines. Drücke beim ersten Mal „Get started“ und fülle die Angaben aus.
Abre los clientes de Google|Open the Google clients|Ouvrez les clients Google|Öffne die Google-Clients
y crea uno de tipo «Desktop app». No pide URI de retorno.|and create one of type "Desktop app". It does not ask for a redirect URI.|et créez-en un de type « Desktop app ». Aucune URI de retour n'est demandée.|und erstelle einen vom Typ „Desktop app“. Eine Rückgabe-URI wird nicht verlangt.
Copia el ID y el secreto antes de cerrar la ventana: Google solo muestra el secreto una vez.|Copy the ID and the secret before closing the window: Google shows the secret only once.|Copiez l'ID et le secret avant de fermer la fenêtre : Google n'affiche le secret qu'une seule fois.|Kopiere ID und Geheimnis, bevor du das Fenster schließt: Google zeigt das Geheimnis nur einmal.
Pégalos aquí y guarda.|Paste them here and save.|Collez-les ici et enregistrez.|Füge sie hier ein und speichere.
ID de cliente|Client ID|ID client|Client-ID
Secreto de cliente|Client secret|Secret client|Clientschlüssel
El secreto se guarda cifrado y no se vuelve a mostrar. Déjalo vacío para conservar el guardado.|The secret is saved encrypted and is not shown again. Leave it empty to keep the saved one.|Le secret est enregistré chiffré et n'est plus affiché. Laissez-le vide pour conserver celui enregistré.|Der Schlüssel wird verschlüsselt gespeichert und nicht mehr angezeigt. Leer lassen, um den gespeicherten zu behalten.
Escribe de nuevo el secreto|Enter the secret again|Saisissez à nouveau le secret|Schlüssel erneut eingeben
No se pudo cifrar el secreto y no se ha guardado. Entra en Windows con la cuenta que usa la estación o consulta la ayuda.|The secret could not be encrypted and was not saved. Sign in to Windows with the account the station uses, or see the help.|Le secret n'a pas pu être chiffré et n'a pas été enregistré. Connectez-vous à Windows avec le compte utilisé par la station ou consultez l'aide.|Der Schlüssel konnte nicht verschlüsselt werden und wurde nicht gespeichert. Melde dich bei Windows mit dem Konto der Station an oder sieh in der Hilfe nach.
Guardar Google|Save Google|Enregistrer Google|Google speichern
Quitar Google|Remove Google|Retirer Google|Google entfernen
Microsoft (OAuth 2.0)|Microsoft (OAuth 2.0)|Microsoft (OAuth 2.0)|Microsoft (OAuth 2.0)
Abre Microsoft Entra|Open Microsoft Entra|Ouvrez Microsoft Entra|Öffne Microsoft Entra
y ve a Registros de aplicaciones → Nuevo registro. Necesitas un directorio de Entra; una cuenta personal puede no tenerlo.|and go to App registrations → New registration. You need an Entra directory; a personal account may not have one.|et allez dans Inscriptions d'applications → Nouvelle inscription. Il faut un annuaire Entra ; un compte personnel peut ne pas en avoir.|und gehe zu App-Registrierungen → Neue Registrierung. Du brauchst ein Entra-Verzeichnis; ein persönliches Konto hat eventuell keines.
En los tipos de cuenta elige «Solo cuentas personales» y registra la aplicación.|Under the account types choose "Personal accounts only" and register the application.|Dans les types de comptes, choisissez « Comptes personnels uniquement » et inscrivez l'application.|Wähle bei den Kontotypen „Nur persönliche Konten“ und registriere die Anwendung.
En Autenticación, agrega una URI de redirección de tipo «Aplicaciones móviles y de escritorio» con esta dirección:|Under Authentication, add a redirect URI of type "Mobile and desktop applications" with this address:|Dans Authentification, ajoutez un URI de redirection de type « Applications mobiles et de bureau » avec cette adresse :|Füge unter Authentifizierung eine Umleitungs-URI vom Typ „Mobil- und Desktopanwendungen“ mit dieser Adresse hinzu:
Copia el ID de aplicación (cliente), pégalo aquí y guarda. No hace falta ningún secreto.|Copy the Application (client) ID, paste it here and save. No secret is needed.|Copiez l'ID d'application (client), collez-le ici et enregistrez. Aucun secret n'est nécessaire.|Kopiere die Anwendungs-ID (Client), füge sie hier ein und speichere. Es ist kein Geheimnis nötig.
ID de aplicación (cliente)|Application (client) ID|ID d'application (client)|Anwendungs-ID (Client)
Guardar Microsoft|Save Microsoft|Enregistrer Microsoft|Microsoft speichern
Quitar Microsoft|Remove Microsoft|Retirer Microsoft|Microsoft entfernen
SAML 2.0 (cuentas de empresa o club)|SAML 2.0 (company or club accounts)|SAML 2.0 (comptes d'entreprise ou de club)|SAML 2.0 (Firmen- oder Clubkonten)
Copia estos dos datos en tu proveedor de identidad:|Copy these two values into your identity provider:|Copiez ces deux valeurs dans votre fournisseur d'identité :|Trage diese beiden Werte bei deinem Identitätsanbieter ein:
URL de respuesta (ACS)|Reply URL (ACS)|URL de réponse (ACS)|Antwort-URL (ACS)
ID de entidad (audiencia)|Entity ID (audience)|ID d'entité (audience)|Entitäts-ID (Audience)
Y copia aquí los que te da el proveedor. Debe firmar la aserción con SHA-256 y enviar un identificador de usuario que no cambie.|And copy the provider's values here. It must sign the assertion with SHA-256 and send a user identifier that does not change.|Et copiez ici celles du fournisseur. Il doit signer l'assertion avec SHA-256 et envoyer un identifiant d'utilisateur qui ne change pas.|Und trage hier die Werte des Anbieters ein. Er muss die Assertion mit SHA-256 signieren und eine unveränderliche Benutzerkennung senden.
URL de inicio de sesión (https)|Sign-in URL (https)|URL de connexion (https)|Anmelde-URL (https)
ID de entidad del proveedor|Provider entity ID|ID d'entité du fournisseur|Entitäts-ID des Anbieters
Certificado de firma (X.509, Base64)|Signing certificate (X.509, Base64)|Certificat de signature (X.509, Base64)|Signaturzertifikat (X.509, Base64)
Guardar SAML|Save SAML|Enregistrer SAML|SAML speichern
Quitar SAML|Remove SAML|Retirer SAML|SAML entfernen
2. Vincula la cuenta|2. Link the account|2. Liez le compte|2. Konto verknüpfen
Guarda antes un proveedor.|Save a provider first.|Enregistrez d'abord un fournisseur.|Speichere zuerst einen Anbieter.
Escribe un nombre para el administrador, por ejemplo su indicativo, o deja la casilla vacía. Después pulsa el botón de su cuenta. Si el administrador no existe, se crea al vincular.|Enter a name for the administrator, for example their call sign, or leave the box empty. Then press the button for their account. If the administrator does not exist, it is created when linking.|Saisissez un nom pour l'administrateur, par exemple son indicatif, ou laissez la case vide. Appuyez ensuite sur le bouton de son compte. Si l'administrateur n'existe pas, il est créé lors de l'association.|Gib einen Namen für den Administrator ein, zum Beispiel sein Rufzeichen, oder lass das Feld leer. Drücke dann die Schaltfläche seines Kontos. Gibt es den Administrator nicht, wird er beim Verknüpfen erstellt.
Escribe un nombre de administrador de 3 a 64 caracteres: letras, números, punto, guion o guion bajo.|Enter an administrator name of 3 to 64 characters: letters, digits, dot, hyphen or underscore.|Saisissez un nom d'administrateur de 3 à 64 caractères : lettres, chiffres, point, tiret ou tiret bas.|Gib einen Administratornamen mit 3 bis 64 Zeichen ein: Buchstaben, Ziffern, Punkt, Bindestrich oder Unterstrich.
Volver al panel|Back to the panel|Retour au panneau|Zurück zum Panel
No se pudo completar el acceso federado.|Federated sign-in could not be completed.|L'accès fédéré n'a pas pu être terminé.|Die föderierte Anmeldung konnte nicht abgeschlossen werden.
La petición ha caducado o se abrió en otro navegador. Vuelve al panel y empieza de nuevo.|The request expired or was opened in another browser. Go back to the panel and start again.|La demande a expiré ou a été ouverte dans un autre navigateur. Revenez au panneau et recommencez.|Die Anfrage ist abgelaufen oder wurde in einem anderen Browser geöffnet. Geh zurück zum Panel und beginne von vorn.
El proveedor no autorizó la entrada o se canceló. Vuelve al panel y empieza de nuevo.|The provider did not authorize the sign-in, or it was cancelled. Go back to the panel and start again.|Le fournisseur n'a pas autorisé la connexion ou elle a été annulée. Revenez au panneau et recommencez.|Der Anbieter hat die Anmeldung nicht autorisiert oder sie wurde abgebrochen. Geh zurück zum Panel und beginne von vorn.
No se pudo conectar con el proveedor. Comprueba la conexión a Internet de este PC.|Could not connect to the provider. Check this PC's Internet connection.|Impossible de joindre le fournisseur. Vérifiez la connexion Internet de ce PC.|Der Anbieter ist nicht erreichbar. Prüfe die Internetverbindung dieses PCs.
El proveedor rechazó los datos de la estación. Revisa en Ajustes el ID y el secreto.|The provider refused the station's details. Check the ID and the secret in Settings.|Le fournisseur a refusé les données de la station. Vérifiez l'ID et le secret dans Réglages.|Der Anbieter hat die Daten der Station abgelehnt. Prüfe ID und Geheimnis in den Einstellungen.
La respuesta del proveedor no superó la comprobación de seguridad. Comprueba la hora de este PC y la configuración del proveedor.|The provider's answer did not pass the security check. Check this PC's clock and the provider's settings.|La réponse du fournisseur n'a pas passé le contrôle de sécurité. Vérifiez l'heure de ce PC et la configuration du fournisseur.|Die Antwort des Anbieters hat die Sicherheitsprüfung nicht bestanden. Prüfe die Uhrzeit dieses PCs und die Einstellungen des Anbieters.
La sesión del PIN terminó antes de vincular la cuenta. Entra otra vez con el PIN y repítelo.|The PIN session ended before the account was linked. Sign in with the PIN again and repeat it.|La session du PIN s'est terminée avant l'association du compte. Reconnectez-vous avec le PIN et recommencez.|Die PIN-Sitzung endete, bevor das Konto verknüpft wurde. Melde dich erneut mit der PIN an und wiederhole es.
Esa cuenta externa o ese administrador ya tienen un vínculo con este proveedor. Prueba a entrar con la cuenta.|That external account or that administrator already has a link with this provider. Try signing in with the account.|Ce compte externe ou cet administrateur a déjà une association avec ce fournisseur. Essayez de vous connecter avec le compte.|Dieses externe Konto oder dieser Administrator ist bereits mit diesem Anbieter verknüpft. Versuche, dich mit dem Konto anzumelden.
Esta cuenta todavía no está vinculada. Entra con el PIN y vincúlala en Ajustes, apartado 2. Vincula la cuenta.|This account is not linked yet. Sign in with the PIN and link it in Settings, section 2. Link the account.|Ce compte n'est pas encore associé. Connectez-vous avec le PIN et associez-le dans Réglages, section 2. Liez le compte.|Dieses Konto ist noch nicht verknüpft. Melde dich mit der PIN an und verknüpfe es in den Einstellungen, Abschnitt 2. Konto verknüpfen.
Nombre del administrador|Administrator name|Nom de l'administrateur|Name des Administrators
Vincular SAML|Link SAML|Associer SAML|SAML verknüpfen
Para vincular, abre el panel en localhost y entra con el PIN|To link, open the panel on localhost and sign in with the PIN|Pour lier, ouvrez le panneau sur localhost et connectez-vous avec le PIN|Zum Verknüpfen das Panel über localhost öffnen und mit der PIN anmelden
{0} guardado. Ahora vincula una cuenta.|{0} saved. Now link an account.|{0} enregistré. Liez maintenant un compte.|{0} gespeichert. Verknüpfe jetzt ein Konto.
{0} quitado del panel.|{0} removed from the panel.|{0} retiré du panneau.|{0} aus dem Panel entfernt.
Google Workspace no acepta por SAML una dirección de este PC: para esas cuentas usa Google (OAuth 2.0).|Google Workspace does not accept an address on this PC through SAML: for those accounts use Google (OAuth 2.0).|Google Workspace n'accepte pas par SAML une adresse de ce PC : pour ces comptes, utilisez Google (OAuth 2.0).|Google Workspace akzeptiert über SAML keine Adresse auf diesem PC: Nutze für diese Konten Google (OAuth 2.0).
Usuarios|Users|Utilisateurs|Benutzer
Administradores de este panel y las cuentas con las que entran.|Administrators of this panel and the accounts they sign in with.|Administrateurs de ce panneau et comptes avec lesquels ils se connectent.|Administratoren dieses Panels und die Konten, mit denen sie sich anmelden.
Aquí ves solo tus cuentas. Para gestionar usuarios y proveedores, sal y entra con el PIN.|Here you see only your own accounts. To manage users and providers, sign out and sign in with the PIN.|Vous ne voyez ici que vos comptes. Pour gérer les utilisateurs et les fournisseurs, déconnectez-vous et reconnectez-vous avec le PIN.|Hier siehst du nur deine eigenen Konten. Um Benutzer und Anbieter zu verwalten, melde dich ab und mit der PIN wieder an.
Todavía no hay administradores. Vincula una cuenta externa más abajo o crea uno con contraseña.|There are no administrators yet. Link an external account below or create one with a password.|Il n'y a pas encore d'administrateur. Associez un compte externe plus bas ou créez-en un avec un mot de passe.|Es gibt noch keine Administratoren. Verknüpfe weiter unten ein externes Konto oder erstelle einen mit Passwort.
Añadir un administrador con contraseña|Add an administrator with a password|Ajouter un administrateur avec mot de passe|Administrator mit Passwort hinzufügen
Crear administrador|Create administrator|Créer l'administrateur|Administrator erstellen
Ayuda: quién puede entrar y qué puede hacer|Help: who can sign in and what they can do|Aide : qui peut se connecter et ce qu'il peut faire|Hilfe: wer sich anmelden kann und was erlaubt ist
Propietario: entra con el PIN. Es el único que gestiona los usuarios, los proveedores y el propio PIN.|Owner: signs in with the PIN. The only one who manages users, providers and the PIN itself.|Propriétaire : se connecte avec le PIN. Lui seul gère les utilisateurs, les fournisseurs et le PIN lui-même.|Eigentümer: meldet sich mit der PIN an. Nur er verwaltet Benutzer, Anbieter und die PIN selbst.
Administradores: entran con su contraseña o con su cuenta de Google, Microsoft o SAML. Gestionan radios, operadores, accesos y copias. Solo pueden entrar en este PC.|Administrators: sign in with their password or with their Google, Microsoft or SAML account. They manage radios, operators, access and backups. They can sign in only on this PC.|Administrateurs : se connectent avec leur mot de passe ou leur compte Google, Microsoft ou SAML. Ils gèrent les radios, les opérateurs, les accès et les sauvegardes. Ils ne peuvent se connecter que sur ce PC.|Administratoren: melden sich mit ihrem Passwort oder ihrem Google-, Microsoft- oder SAML-Konto an. Sie verwalten Funkgeräte, Operatoren, Zugänge und Sicherungen. Die Anmeldung geht nur an diesem PC.
Operadores de radio: usan la radio a distancia desde un dispositivo dado de alta. No entran en este panel. Se gestionan en|Radio operators: use the radio remotely from an enrolled device. They do not sign in to this panel. They are managed in|Opérateurs radio : utilisent la radio à distance depuis un appareil inscrit. Ils ne se connectent pas à ce panneau. Ils se gèrent dans|Funkoperatoren: nutzen das Funkgerät aus der Ferne mit einem angemeldeten Gerät. Sie melden sich nicht in diesem Panel an. Verwaltet werden sie unter
Ayuda: añadir, desvincular y revocar|Help: add, unlink and revoke|Aide : ajouter, dissocier et révoquer|Hilfe: hinzufügen, trennen und widerrufen
Añadir con una cuenta externa: configura el proveedor, escribe el nombre en «2. Vincula la cuenta» y pulsa el botón de su cuenta. El administrador se crea al volver.|Add with an external account: set up the provider, enter the name in “2. Link the account” and press the button for their account. The administrator is created when you return.|Ajouter avec un compte externe : configurez le fournisseur, saisissez le nom dans « 2. Liez le compte » et appuyez sur le bouton de son compte. L'administrateur est créé au retour.|Mit einem externen Konto hinzufügen: Richte den Anbieter ein, gib den Namen unter „2. Konto verknüpfen“ ein und drücke die Schaltfläche des Kontos. Der Administrator wird bei der Rückkehr erstellt.
Añadir otra cuenta a un administrador: pulsa «Vincular otra cuenta» en su ficha. Cada administrador admite una cuenta de cada proveedor.|Add another account to an administrator: press “Link another account” on their entry. Each administrator can have one account per provider.|Ajouter un autre compte à un administrateur : appuyez sur « Associer un autre compte » dans sa fiche. Chaque administrateur accepte un compte par fournisseur.|Einem Administrator ein weiteres Konto hinzufügen: Drücke in seinem Eintrag „Weiteres Konto verknüpfen“. Pro Anbieter ist ein Konto je Administrator möglich.
Desvincular: esa cuenta externa deja de entrar. El administrador sigue existiendo y se cierran sus sesiones.|Unlink: that external account can no longer sign in. The administrator still exists and their sessions are closed.|Dissocier : ce compte externe ne peut plus se connecter. L'administrateur existe toujours et ses sessions sont fermées.|Trennen: Dieses externe Konto kann sich nicht mehr anmelden. Der Administrator bleibt bestehen und seine Sitzungen werden geschlossen.
Revocar: el administrador no puede entrar de ninguna forma y se cierran sus sesiones. Con «Reactivar» recupera el acceso con sus cuentas y su contraseña.|Revoke: the administrator cannot sign in at all and their sessions are closed. “Restore” gives back access with their accounts and password.|Révoquer : l'administrateur ne peut plus se connecter du tout et ses sessions sont fermées. « Réactiver » rétablit l'accès avec ses comptes et son mot de passe.|Widerrufen: Der Administrator kann sich gar nicht mehr anmelden und seine Sitzungen werden geschlossen. „Reaktivieren“ gibt den Zugang mit seinen Konten und seinem Passwort zurück.
De cada cuenta externa se guardan en este PC un identificador, el correo o nombre que envía el proveedor y la fecha del vínculo. Nunca su contraseña.|For each external account, this PC stores an identifier, the email address or name the provider sends and the date of the link. Never its password.|Pour chaque compte externe, ce PC enregistre un identifiant, l'e-mail ou le nom envoyé par le fournisseur et la date de l'association. Jamais son mot de passe.|Für jedes externe Konto speichert dieser PC eine Kennung, die E-Mail-Adresse oder den Namen vom Anbieter und das Datum der Verknüpfung. Niemals das Passwort.
Ayuda: si no puedes entrar|Help: if you cannot sign in|Aide : si vous ne pouvez pas vous connecter|Hilfe: wenn du dich nicht anmelden kannst
No aparece el botón de Google, Microsoft o SAML: ninguna cuenta de ese proveedor está vinculada, su administrador está revocado o has abierto el panel con 127.0.0.1 en lugar de localhost.|The Google, Microsoft or SAML button is missing: no account of that provider is linked, its administrator is revoked, or you opened the panel with 127.0.0.1 instead of localhost.|Le bouton Google, Microsoft ou SAML n'apparaît pas : aucun compte de ce fournisseur n'est associé, son administrateur est révoqué ou vous avez ouvert le panneau avec 127.0.0.1 au lieu de localhost.|Die Schaltfläche für Google, Microsoft oder SAML fehlt: Kein Konto dieses Anbieters ist verknüpft, sein Administrator ist widerrufen oder du hast das Panel mit 127.0.0.1 statt localhost geöffnet.
La página dice que la cuenta no está vinculada: entra con el PIN y vincúlala.|The page says the account is not linked: sign in with the PIN and link it.|La page indique que le compte n'est pas associé : connectez-vous avec le PIN et associez-le.|Die Seite meldet, dass das Konto nicht verknüpft ist: Melde dich mit der PIN an und verknüpfe es.
Demasiados intentos con la contraseña: espera 15 minutos. Con «Revocar» y después «Reactivar» se desbloquea antes.|Too many password attempts: wait 15 minutes. “Revoke” followed by “Restore” unlocks it sooner.|Trop de tentatives de mot de passe : attendez 15 minutes. « Révoquer » puis « Réactiver » le débloque plus tôt.|Zu viele Passwortversuche: Warte 15 Minuten. „Widerrufen“ und danach „Reaktivieren“ entsperrt früher.
Has olvidado el PIN: detén la estación, cambia de nombre el archivo remote-admin.json de su carpeta de configuración y arráncala. Pedirá crear un PIN nuevo. Los administradores y sus cuentas se conservan.|You forgot the PIN: stop the station, rename the remote-admin.json file in its configuration folder and start it. It will ask you to create a new PIN. Administrators and their accounts are kept.|PIN oublié : arrêtez la station, renommez le fichier remote-admin.json de son dossier de configuration et redémarrez-la. Elle demandera de créer un nouveau PIN. Les administrateurs et leurs comptes sont conservés.|PIN vergessen: Stoppe die Station, benenne die Datei remote-admin.json in ihrem Konfigurationsordner um und starte sie. Du wirst dann aufgefordert, eine neue PIN zu erstellen. Administratoren und ihre Konten bleiben erhalten.
Tampoco incluye los administradores, sus cuentas vinculadas ni los proveedores. Si restauras la estación en otro PC, configúralos de nuevo.|Nor does it include the administrators, their linked accounts or the providers. If you restore the station on another PC, set them up again.|Elle n'inclut pas non plus les administrateurs, leurs comptes associés ni les fournisseurs. Si vous restaurez la station sur un autre PC, configurez-les de nouveau.|Sie enthält auch keine Administratoren, verknüpften Konten oder Anbieter. Wenn du die Station auf einem anderen PC wiederherstellst, richte sie neu ein.
Ese administrador está revocado. Reactívalo en Usuarios o elige otro nombre.|That administrator was revoked. Restore it in Users or choose another name.|Cet administrateur est révoqué. Réactivez-le dans Utilisateurs ou choisissez un autre nom.|Dieser Administrator wurde widerrufen. Reaktiviere ihn unter Benutzer oder wähle einen anderen Namen.
Ese administrador no tiene ninguna cuenta vinculada con este proveedor.|That administrator has no account linked with this provider.|Cet administrateur n'a aucun compte associé à ce fournisseur.|Dieser Administrator hat kein verknüpftes Konto bei diesem Anbieter.
Revocado|Revoked|Révoqué|Widerrufen
Último acceso:|Last sign-in:|Dernière connexion :|Letzte Anmeldung:
Sin accesos registrados|No sign-ins recorded|Aucune connexion enregistrée|Keine Anmeldungen erfasst
El correo aparecerá la próxima vez que entre con esta cuenta.|The email address will appear the next time they sign in with this account.|L'e-mail apparaîtra lors de la prochaine connexion avec ce compte.|Die E-Mail-Adresse erscheint bei der nächsten Anmeldung mit diesem Konto.
Vinculada:|Linked:|Associé :|Verknüpft:
Desvincular|Unlink|Dissocier|Trennen
¿Desvincular? Esta cuenta dejará de entrar.|Unlink? This account will no longer be able to sign in.|Dissocier ? Ce compte ne pourra plus se connecter.|Trennen? Dieses Konto kann sich dann nicht mehr anmelden.
Sí, desvincular|Yes, unlink|Oui, dissocier|Ja, trennen
Cuenta desvinculada.|Account unlinked.|Compte dissocié.|Konto getrennt.
Desvincular {0} de {1}|Unlink {0} from {1}|Dissocier {0} de {1}|{0} von {1} trennen
Sin cuentas externas vinculadas.|No external accounts linked.|Aucun compte externe associé.|Keine externen Konten verknüpft.
Reactivar|Restore|Réactiver|Reaktivieren
Reactivar {0}|Restore {0}|Réactiver {0}|{0} reaktivieren
Administrador reactivado.|Administrator restored.|Administrateur réactivé.|Administrator reaktiviert.
Vincular otra cuenta|Link another account|Associer un autre compte|Weiteres Konto verknüpfen
Vincular otra cuenta a {0}|Link another account to {0}|Associer un autre compte à {0}|Weiteres Konto mit {0} verknüpfen
Revocar|Revoke|Révoquer|Widerrufen
Revocar {0}|Revoke {0}|Révoquer {0}|{0} widerrufen
¿Revocar? No podrá entrar y se cerrarán sus sesiones.|Revoke? They will not be able to sign in and their sessions will be closed.|Révoquer ? Il ne pourra plus se connecter et ses sessions seront fermées.|Widerrufen? Eine Anmeldung ist dann nicht mehr möglich und die Sitzungen werden geschlossen.
Sí, revocar|Yes, revoke|Oui, révoquer|Ja, widerrufen
Administrador revocado.|Administrator revoked.|Administrateur révoqué.|Administrator widerrufen.
Receptor SDR para ver el espectro y escuchar. El agente lo instala, lo configura, lo arranca con la estación y lo cierra con ella.|SDR receiver to see the spectrum and listen. The agent installs it, sets it up, starts it with the station and closes it with the station.|Récepteur SDR pour voir le spectre et écouter. L'agent l'installe, le configure, le démarre avec la station et le ferme avec elle.|SDR-Empfänger, um das Spektrum zu sehen und zu hören. Der Agent installiert und konfiguriert ihn, startet ihn mit der Station und schließt ihn mit ihr.
Para instalarlo o cambiarlo, sal y entra con el PIN.|To install or change it, sign out and sign in with the PIN.|Pour l'installer ou le modifier, déconnectez-vous et reconnectez-vous avec le PIN.|Zum Installieren oder Ändern melde dich ab und mit der PIN wieder an.
Radio que lo muestra a sus operadores|Radio that shows it to its operators|Radio qui l'affiche à ses opérateurs|Funkgerät, das ihn seinen Operatoren zeigt
Acepto la licencia de FoxSDR: gratis solo para uso no comercial.|I accept the FoxSDR licence: free for noncommercial use only.|J'accepte la licence de FoxSDR : gratuit uniquement pour un usage non commercial.|Ich akzeptiere die FoxSDR-Lizenz: kostenlos nur für nichtkommerzielle Nutzung.
Leer la licencia|Read the licence|Lire la licence|Lizenz lesen
Instalar y activar FoxSDR|Install and enable FoxSDR|Installer et activer FoxSDR|FoxSDR installieren und aktivieren
Activar FoxSDR|Enable FoxSDR|Activer FoxSDR|FoxSDR aktivieren
Abrir FoxSDR en este PC|Open FoxSDR on this PC|Ouvrir FoxSDR sur ce PC|FoxSDR auf diesem PC öffnen
Arrancar FoxSDR|Start FoxSDR|Démarrer FoxSDR|FoxSDR starten
Desactivar FoxSDR|Disable FoxSDR|Désactiver FoxSDR|FoxSDR deaktivieren
Ayuda: FoxSDR paso a paso|Help: FoxSDR step by step|Aide : FoxSDR pas à pas|Hilfe: FoxSDR Schritt für Schritt
Necesitas un receptor SDR: conectado a este PC, como un RTL-SDR, Airspy, HackRF o SDRplay, o por red, como un ADALM-Pluto. Una radio como la FTX-1 no sirve de receptor. Sin él, FoxSDR solo muestra una señal de prueba.|You need an SDR receiver: connected to this PC, such as an RTL-SDR, Airspy, HackRF or SDRplay, or over the network, such as an ADALM-Pluto. A radio like the FTX-1 does not work as the receiver. Without one, FoxSDR only shows a test signal.|Il faut un récepteur SDR : connecté à ce PC, comme un RTL-SDR, Airspy, HackRF ou SDRplay, ou par le réseau, comme un ADALM-Pluto. Une radio comme le FTX-1 ne peut pas servir de récepteur. Sans lui, FoxSDR n'affiche qu'un signal de test.|Du brauchst einen SDR-Empfänger: an diesem PC, wie RTL-SDR, Airspy, HackRF oder SDRplay, oder im Netzwerk, wie ein ADALM-Pluto. Ein Funkgerät wie das FTX-1 taugt nicht als Empfänger. Ohne ihn zeigt FoxSDR nur ein Testsignal.
Al instalar, el agente descarga la versión 0.99.122 (50 MB) de la página oficial de FoxSDR y comprueba que el archivo es el esperado. El instalador no lleva firma digital de su autor.|When installing, the agent downloads version 0.99.122 (50 MB) from the official FoxSDR page and checks that the file is the expected one. The installer has no digital signature from its author.|Lors de l'installation, l'agent télécharge la version 0.99.122 (50 Mo) depuis la page officielle de FoxSDR et vérifie que le fichier est celui attendu. L'installateur ne porte pas de signature numérique de son auteur.|Bei der Installation lädt der Agent Version 0.99.122 (50 MB) von der offiziellen FoxSDR-Seite und prüft, ob die Datei die erwartete ist. Das Installationsprogramm trägt keine digitale Signatur seines Autors.
Se instala solo para tu usuario de Windows y su página web se abre solo en este PC. Si ya tenías FoxSDR, se usa el tuyo y se conservan sus ajustes.|It is installed only for your Windows user, and its web page opens only on this PC. If you already had FoxSDR, yours is used and its settings are kept.|Il s'installe uniquement pour votre utilisateur Windows et sa page web ne s'ouvre que sur ce PC. Si vous aviez déjà FoxSDR, le vôtre est utilisé et ses réglages sont conservés.|Er wird nur für deinen Windows-Benutzer installiert, und seine Webseite öffnet sich nur auf diesem PC. Hattest du FoxSDR schon, wird deine Installation genutzt und ihre Einstellungen bleiben erhalten.
FoxSDR abre su ventana en el escritorio. La primera vez muestra un asistente: elige en él tu receptor. Después pulsa Start.|FoxSDR opens its window on the desktop. The first time it shows an assistant: choose your receiver in it. Then press Start.|FoxSDR ouvre sa fenêtre sur le bureau. La première fois, il affiche un assistant : choisissez-y votre récepteur. Appuyez ensuite sur Start.|FoxSDR öffnet sein Fenster auf dem Desktop. Beim ersten Mal zeigt es einen Assistenten: Wähle darin deinen Empfänger. Drücke danach Start.
Con un RTL-SDR en Windows, abre RADIO SETUP en FoxSDR y pulsa INSTALL DRIVER. Un Airspy o HackRF necesita antes el controlador WinUSB con Zadig. Un SDRplay necesita la API de sdrplay.com.|With an RTL-SDR on Windows, open RADIO SETUP in FoxSDR and press INSTALL DRIVER. An Airspy or HackRF first needs the WinUSB driver with Zadig. An SDRplay needs the API from sdrplay.com.|Avec un RTL-SDR sous Windows, ouvrez RADIO SETUP dans FoxSDR et appuyez sur INSTALL DRIVER. Un Airspy ou HackRF nécessite d'abord le pilote WinUSB avec Zadig. Un SDRplay nécessite l'API de sdrplay.com.|Mit einem RTL-SDR unter Windows öffne RADIO SETUP in FoxSDR und drücke INSTALL DRIVER. Ein Airspy oder HackRF braucht zuerst den WinUSB-Treiber mit Zadig. Ein SDRplay braucht die API von sdrplay.com.
Los operadores a distancia ven el estado, la frecuencia, el modo y la señal en los ajustes de su radio. El sonido y el espectro de FoxSDR se ven solo en este PC.|Remote operators see the status, frequency, mode and signal in their radio's settings. FoxSDR's sound and spectrum are available only on this PC.|Les opérateurs à distance voient l'état, la fréquence, le mode et le signal dans les réglages de leur radio. Le son et le spectre de FoxSDR ne sont disponibles que sur ce PC.|Entfernte Operatoren sehen Status, Frequenz, Betriebsart und Signal in den Einstellungen ihres Funkgeräts. Ton und Spektrum von FoxSDR gibt es nur auf diesem PC.
Mientras esté activado, el agente cierra FoxSDR al parar la estación, aunque lo hayas abierto tú. Desactivar lo cierra y deja de arrancarlo. Para quitarlo del PC, usa Aplicaciones instaladas de Windows.|While it is enabled, the agent closes FoxSDR when the station stops, even if you opened it. Disabling closes it and stops starting it. To remove it from the PC, use Installed apps in Windows.|Tant qu'il est activé, l'agent ferme FoxSDR à l'arrêt de la station, même si vous l'avez ouvert. Désactiver le ferme et cesse de le démarrer. Pour le supprimer du PC, utilisez Applications installées de Windows.|Solange er aktiviert ist, schließt der Agent FoxSDR beim Stoppen der Station, auch wenn du ihn geöffnet hast. Deaktivieren schließt ihn und startet ihn nicht mehr. Zum Entfernen vom PC nutze Installierte Apps in Windows.
En Linux el agente no lo instala: sigue la guía.|On Linux the agent does not install it: follow the guide.|Sous Linux, l'agent ne l'installe pas : suivez le guide.|Unter Linux installiert der Agent ihn nicht: Folge der Anleitung.
Guía de FoxSDR|FoxSDR guide|Guide de FoxSDR|FoxSDR-Anleitung
FoxSDR en otro equipo|FoxSDR on another computer|FoxSDR sur un autre ordinateur|FoxSDR auf einem anderen Computer
Preparando FoxSDR…|Preparing FoxSDR…|Préparation de FoxSDR…|FoxSDR wird vorbereitet…
Descargando FoxSDR de su página oficial…|Downloading FoxSDR from its official page…|Téléchargement de FoxSDR depuis sa page officielle…|FoxSDR wird von der offiziellen Seite geladen…
Instalando FoxSDR…|Installing FoxSDR…|Installation de FoxSDR…|FoxSDR wird installiert…
FoxSDR no está activado.|FoxSDR is not enabled.|FoxSDR n'est pas activé.|FoxSDR ist nicht aktiviert.
FoxSDR está en marcha.|FoxSDR is running.|FoxSDR est en marche.|FoxSDR läuft.
FoxSDR está abierto, pero su web no responde. Revisa Web access en FoxSDR.|FoxSDR is open, but its web does not answer. Check Web access in FoxSDR.|FoxSDR est ouvert, mais son site web ne répond pas. Vérifiez Web access dans FoxSDR.|FoxSDR ist geöffnet, aber seine Webseite antwortet nicht. Prüfe Web access in FoxSDR.
Cerrando FoxSDR…|Closing FoxSDR…|Fermeture de FoxSDR…|FoxSDR wird geschlossen…
Activa el modo multioperador para usar FoxSDR.|Enable multi-operator mode to use FoxSDR.|Activez le mode multi-opérateur pour utiliser FoxSDR.|Aktiviere den Mehrbenutzermodus, um FoxSDR zu nutzen.
FoxSDR está arrancando.|FoxSDR is starting.|FoxSDR démarre.|FoxSDR startet.
FoxSDR está activado, pero cerrado.|FoxSDR is enabled but closed.|FoxSDR est activé, mais fermé.|FoxSDR ist aktiviert, aber geschlossen.
FoxSDR está en marcha con contraseña: el agente no puede leer su estado.|FoxSDR is running with a password: the agent cannot read its status.|FoxSDR est en marche avec un mot de passe : l'agent ne peut pas lire son état.|FoxSDR läuft mit Passwort: Der Agent kann seinen Status nicht lesen.
Arranca la estación para usar FoxSDR.|Start the station to use FoxSDR.|Démarrez la station pour utiliser FoxSDR.|Starte die Station, um FoxSDR zu nutzen.
En este sistema el agente no instala FoxSDR. Sigue la guía.|On this system the agent does not install FoxSDR. Follow the guide.|Sur ce système, l'agent n'installe pas FoxSDR. Suivez le guide.|Auf diesem System installiert der Agent FoxSDR nicht. Folge der Anleitung.
Elige una radio y acepta la licencia de FoxSDR.|Choose a radio and accept the FoxSDR licence.|Choisissez une radio et acceptez la licence de FoxSDR.|Wähle ein Funkgerät und akzeptiere die FoxSDR-Lizenz.
Esa radio no está en esta estación.|That radio is not on this station.|Cette radio n'est pas dans cette station.|Dieses Funkgerät gehört nicht zu dieser Station.
El agente solo instala FoxSDR en Windows.|The agent installs FoxSDR only on Windows.|L'agent n'installe FoxSDR que sous Windows.|Der Agent installiert FoxSDR nur unter Windows.
FoxSDR todavía se está preparando.|FoxSDR is still being prepared.|FoxSDR est encore en préparation.|FoxSDR wird noch vorbereitet.
No se ha podido descargar FoxSDR. Comprueba la conexión a internet y vuelve a intentarlo.|FoxSDR could not be downloaded. Check the internet connection and try again.|FoxSDR n'a pas pu être téléchargé. Vérifiez la connexion internet et réessayez.|FoxSDR konnte nicht geladen werden. Prüfe die Internetverbindung und versuche es erneut.
El archivo descargado no es el esperado y no se ha ejecutado.|The downloaded file is not the expected one and was not run.|Le fichier téléchargé n'est pas celui attendu et n'a pas été exécuté.|Die geladene Datei ist nicht die erwartete und wurde nicht ausgeführt.
El instalador de FoxSDR no ha terminado bien. Vuelve a intentarlo.|The FoxSDR installer did not finish correctly. Try again.|L'installateur de FoxSDR ne s'est pas terminé correctement. Réessayez.|Das FoxSDR-Installationsprogramm wurde nicht korrekt beendet. Versuche es erneut.
FoxSDR está abierto. Ciérralo y vuelve a intentarlo.|FoxSDR is open. Close it and try again.|FoxSDR est ouvert. Fermez-le et réessayez.|FoxSDR ist geöffnet. Schließe es und versuche es erneut.
No se han podido leer los ajustes de FoxSDR y no se han cambiado. Abre FoxSDR una vez, ciérralo y vuelve a intentarlo.|FoxSDR's settings could not be read and were not changed. Open FoxSDR once, close it and try again.|Les réglages de FoxSDR n'ont pas pu être lus et n'ont pas été modifiés. Ouvrez FoxSDR une fois, fermez-le et réessayez.|Die FoxSDR-Einstellungen konnten nicht gelesen werden und wurden nicht geändert. Öffne FoxSDR einmal, schließe es und versuche es erneut.
No hay ningún puerto libre para FoxSDR.|There is no free port for FoxSDR.|Aucun port libre pour FoxSDR.|Kein freier Port für FoxSDR.
FoxSDR no ha podido arrancar.|FoxSDR could not start.|FoxSDR n'a pas pu démarrer.|FoxSDR konnte nicht starten.
No se ha podido preparar FoxSDR. Mira el registro de la estación.|FoxSDR could not be prepared. Check the station log.|FoxSDR n'a pas pu être préparé. Consultez le journal de la station.|FoxSDR konnte nicht vorbereitet werden. Sieh im Stationsprotokoll nach.
SDRangel: receptor y espectro|SDRangel: receiver and spectrum|SDRangel : récepteur et spectre|SDRangel: Empfänger und Spektrum
El agente instala SDRangel, pone el controlador del receptor, lo abre con la estación y muestra su espectro en la consola de los operadores.|The agent installs SDRangel, adds the receiver driver, opens it with the station and shows its spectrum on the operators' console.|L'agent installe SDRangel, ajoute le pilote du récepteur, l'ouvre avec la station et affiche son spectre dans la console des opérateurs.|Der Agent installiert SDRangel, richtet den Treiber des Empfängers ein, öffnet es mit der Station und zeigt sein Spektrum in der Konsole der Operatoren.
Radio que muestra este espectro|Radio that shows this spectrum|Radio qui affiche ce spectre|Funkgerät, das dieses Spektrum zeigt
Seguir la frecuencia de la radio|Follow the radio frequency|Suivre la fréquence de la radio|Der Frequenz des Funkgeräts folgen
Instalar y activar SDRangel|Install and enable SDRangel|Installer et activer SDRangel|SDRangel installieren und aktivieren
Activar SDRangel|Enable SDRangel|Activer SDRangel|SDRangel aktivieren
Instalar el controlador del receptor|Install the receiver driver|Installer le pilote du récepteur|Treiber des Empfängers installieren
Volver a abrir SDRangel|Open SDRangel again|Rouvrir SDRangel|SDRangel erneut öffnen
Desactivar SDRangel|Disable SDRangel|Désactiver SDRangel|SDRangel deaktivieren
Ayuda: SDRangel paso a paso|Help: SDRangel step by step|Aide : SDRangel pas à pas|Hilfe: SDRangel Schritt für Schritt
Conecta el receptor SDR a este PC. El agente reconoce RTL-SDR, HackRF, Airspy y Airspy HF+. Para un SDRplay instala antes la API de sdrplay.com.|Connect the SDR receiver to this PC. The agent recognises RTL-SDR, HackRF, Airspy and Airspy HF+. For an SDRplay, first install the API from sdrplay.com.|Connectez le récepteur SDR à ce PC. L'agent reconnaît RTL-SDR, HackRF, Airspy et Airspy HF+. Pour un SDRplay, installez d'abord l'API de sdrplay.com.|Schließe den SDR-Empfänger an diesen PC an. Der Agent erkennt RTL-SDR, HackRF, Airspy und Airspy HF+. Für einen SDRplay installiere zuerst die API von sdrplay.com.
Para usar el receptor como una radio más, pulsa «Añadir el receptor SDR» en Radios, reinicia el agente, dale permiso en Operadores y elígelo aquí. Solo recibe.|To use the receiver as one more radio, press “Add the SDR receiver” in Radios, restart the agent, give it permission in Operators and choose it here. It only receives.|Pour utiliser le récepteur comme une radio de plus, appuyez sur « Ajouter le récepteur SDR » dans Radios, redémarrez l'agent, donnez-lui l'autorisation dans Opérateurs et choisissez-le ici. Il ne fait que recevoir.|Um den Empfänger als weiteres Funkgerät zu nutzen, drücke unter Funkgeräte „SDR-Empfänger hinzufügen“, starte den Agenten neu, gib ihn unter Operatoren frei und wähle ihn hier. Er empfängt nur.
Pulsa el botón. En Windows, Ubuntu y Mac con procesador Apple, el agente descarga la versión 8.4.0 de la página oficial (entre 170 y 550 MB) y comprueba que el archivo es el esperado. En Debian y Kali usa el paquete del propio sistema.|Press the button. On Windows, Ubuntu and Macs with an Apple processor, the agent downloads version 8.4.0 from the official page (between 170 and 550 MB) and checks that the file is the expected one. On Debian and Kali it uses the system's own package.|Appuyez sur le bouton. Sous Windows, Ubuntu et Mac à processeur Apple, l'agent télécharge la version 8.4.0 depuis la page officielle (entre 170 et 550 Mo) et vérifie que le fichier est celui attendu. Sous Debian et Kali, il utilise le paquet du système.|Drücke die Taste. Unter Windows, Ubuntu und auf Macs mit Apple-Prozessor lädt der Agent Version 8.4.0 von der offiziellen Seite (170 bis 550 MB) und prüft, ob es die erwartete Datei ist. Unter Debian und Kali nutzt er das Paket des Systems.
Windows y Linux piden permiso de administrador una vez, en la pantalla de este PC. El controlador es WinUSB, el que ya trae Windows; en Linux basta con dar acceso al receptor y en Mac no hace falta nada.|Windows and Linux ask for administrator permission once, on this PC's screen. The driver is WinUSB, which Windows already includes; on Linux giving access to the receiver is enough, and a Mac needs nothing.|Windows et Linux demandent une fois l'autorisation d'administrateur, sur l'écran de ce PC. Le pilote est WinUSB, déjà inclus dans Windows ; sous Linux il suffit de donner accès au récepteur et sur Mac rien n'est nécessaire.|Windows und Linux fragen einmal nach Administratorrechten, auf dem Bildschirm dieses PCs. Der Treiber ist WinUSB, den Windows schon mitbringt; unter Linux genügt der Zugriff auf den Empfänger, ein Mac braucht nichts.
Si durante la instalación aparece una pregunta sobre Claude Desktop, puedes responder No.|If a question about Claude Desktop appears during the installation, you can answer No.|Si une question sur Claude Desktop apparaît pendant l'installation, vous pouvez répondre Non.|Wenn bei der Installation eine Frage zu Claude Desktop erscheint, kannst du mit Nein antworten.
En Windows, Mac y Ubuntu, SDRangel abre su ventana en este PC, porque esos paquetes no traen el servidor sin ventana. Puedes minimizarla, pero no la cierres. En Debian y Kali funciona sin ventana.|On Windows, Mac and Ubuntu, SDRangel opens its window on this PC, because those packages do not include the server without a window. You can minimise it, but do not close it. On Debian and Kali it runs without a window.|Sous Windows, Mac et Ubuntu, SDRangel ouvre sa fenêtre sur ce PC, car ces paquets ne contiennent pas le serveur sans fenêtre. Vous pouvez la réduire, mais ne la fermez pas. Sous Debian et Kali, il fonctionne sans fenêtre.|Unter Windows, Mac und Ubuntu öffnet SDRangel sein Fenster auf diesem PC, weil diese Pakete den Server ohne Fenster nicht enthalten. Du kannst es minimieren, aber schließe es nicht. Unter Debian und Kali läuft es ohne Fenster.
Los operadores ven el espectro al abrir la radio en la consola. Su sonido les llega solo si has añadido el receptor como radio. Para no oírlo en este PC, baja SDRangel en el mezclador de volumen.|Operators see the spectrum when they open the radio on the console. They get its sound only if you added the receiver as a radio. To silence it on this PC, turn SDRangel down in the volume mixer.|Les opérateurs voient le spectre en ouvrant la radio dans la console. Ils n'en reçoivent le son que si vous avez ajouté le récepteur comme radio. Pour ne pas l'entendre sur ce PC, baissez SDRangel dans le mélangeur de volume.|Operatoren sehen das Spektrum, wenn sie das Funkgerät in der Konsole öffnen. Seinen Ton bekommen sie nur, wenn du den Empfänger als Funkgerät hinzugefügt hast. Um ihn an diesem PC nicht zu hören, regle SDRangel im Lautstärkemixer herunter.
No conectes el receptor a la antena con la que transmites sin una protección: la potencia puede dañarlo.|Do not connect the receiver to the antenna you transmit with unless it is protected: the power can damage it.|Ne connectez pas le récepteur à l'antenne d'émission sans protection : la puissance peut l'endommager.|Schließe den Empfänger nicht ungeschützt an die Sendeantenne an: Die Leistung kann ihn beschädigen.
SDRangel también puede transmitir con algunos equipos. El agente solo abre receptores; lo que transmitas desde su ventana queda fuera de los límites de la estación.|SDRangel can also transmit with some devices. The agent only opens receivers; anything you transmit from its window is outside the station limits.|SDRangel peut aussi émettre avec certains appareils. L'agent n'ouvre que des récepteurs ; ce que vous émettez depuis sa fenêtre échappe aux limites de la station.|SDRangel kann mit manchen Geräten auch senden. Der Agent öffnet nur Empfänger; was du aus seinem Fenster sendest, unterliegt nicht den Grenzen der Station.
En otros sistemas (Fedora, Arch, Raspberry Pi OS estable, Mac con Intel) instala SDRangel tú y pulsa el botón: el agente lo abre y lo configura.|On other systems (Fedora, Arch, stable Raspberry Pi OS, Intel Macs) install SDRangel yourself and press the button: the agent opens it and sets it up.|Sur les autres systèmes (Fedora, Arch, Raspberry Pi OS stable, Mac Intel), installez SDRangel vous-même et appuyez sur le bouton : l'agent l'ouvre et le configure.|Auf anderen Systemen (Fedora, Arch, stabiles Raspberry Pi OS, Intel-Macs) installiere SDRangel selbst und drücke die Taste: Der Agent öffnet es und richtet es ein.
Guía de SDRangel|SDRangel guide|Guide de SDRangel|SDRangel-Anleitung
Hay un receptor SDR conectado y todavía no se usa.|An SDR receiver is connected and not yet in use.|Un récepteur SDR est connecté et n'est pas encore utilisé.|Ein SDR-Empfänger ist angeschlossen und wird noch nicht genutzt.
Preparar el receptor|Set up the receiver|Préparer le récepteur|Empfänger einrichten
Preparando SDRangel…|Preparing SDRangel…|Préparation de SDRangel…|SDRangel wird vorbereitet…
Descargando SDRangel de su página oficial…|Downloading SDRangel from its official page…|Téléchargement de SDRangel depuis sa page officielle…|SDRangel wird von der offiziellen Seite geladen…
Instalando SDRangel. Acepta el permiso que pide el sistema…|Installing SDRangel. Accept the permission the system asks for…|Installation de SDRangel. Acceptez l'autorisation demandée par le système…|SDRangel wird installiert. Bestätige die Abfrage des Systems…
Instalando el controlador. Acepta el permiso que pide el sistema…|Installing the driver. Accept the permission the system asks for…|Installation du pilote. Acceptez l'autorisation demandée par le système…|Der Treiber wird installiert. Bestätige die Abfrage des Systems…
Cerrando SDRangel…|Closing SDRangel…|Fermeture de SDRangel…|SDRangel wird geschlossen…
SDRangel no está activado.|SDRangel is not enabled.|SDRangel n'est pas activé.|SDRangel ist nicht aktiviert.
SDRangel está en marcha.|SDRangel is running.|SDRangel est en marche.|SDRangel läuft.
SDRangel está arrancando.|SDRangel is starting.|SDRangel démarre.|SDRangel startet.
SDRangel está activado, pero el agente no lo ha abierto.|SDRangel is enabled, but the agent has not opened it.|SDRangel est activé, mais l'agent ne l'a pas ouvert.|SDRangel ist aktiviert, aber der Agent hat es nicht geöffnet.
SDRangel está cerrado o no responde.|SDRangel is closed or not answering.|SDRangel est fermé ou ne répond pas.|SDRangel ist geschlossen oder antwortet nicht.
Activa el modo multioperador para usar SDRangel.|Enable multi-operator mode to use SDRangel.|Activez le mode multi-opérateur pour utiliser SDRangel.|Aktiviere den Mehrbenutzermodus, um SDRangel zu nutzen.
Arranca la estación para usar SDRangel.|Start the station to use SDRangel.|Démarrez la station pour utiliser SDRangel.|Starte die Station, um SDRangel zu nutzen.
No se ve ningún RTL-SDR, HackRF ni Airspy conectado a este PC.|No RTL-SDR, HackRF or Airspy is seen connected to this PC.|Aucun RTL-SDR, HackRF ou Airspy connecté à ce PC n'est visible.|An diesem PC wird kein RTL-SDR, HackRF oder Airspy erkannt.
Receptor {0}: falta su controlador.|Receiver {0}: its driver is missing.|Récepteur {0} : son pilote manque.|Empfänger {0}: Der Treiber fehlt.
Receptor {0}: listo.|Receiver {0}: ready.|Récepteur {0} : prêt.|Empfänger {0}: bereit.
Desactiva antes SDRangel: los dos usan el mismo receptor.|Disable SDRangel first: both use the same receiver.|Désactivez d'abord SDRangel : les deux utilisent le même récepteur.|Deaktiviere zuerst SDRangel: Beide nutzen denselben Empfänger.
Elige una radio de esta estación.|Choose a radio of this station.|Choisissez une radio de cette station.|Wähle ein Funkgerät dieser Station.
Desactiva antes FoxSDR: los dos usan el mismo receptor.|Disable FoxSDR first: both use the same receiver.|Désactivez d'abord FoxSDR : les deux utilisent le même récepteur.|Deaktiviere zuerst FoxSDR: Beide nutzen denselben Empfänger.
El agente no puede usar SDRangel en este sistema.|The agent cannot use SDRangel on this system.|L'agent ne peut pas utiliser SDRangel sur ce système.|Der Agent kann SDRangel auf diesem System nicht nutzen.
No hay un paquete de SDRangel que el agente pueda instalar en este sistema. Instálalo tú y vuelve a pulsar el botón: el agente lo encontrará y hará el resto.|There is no SDRangel package the agent can install on this system. Install it yourself and press the button again: the agent will find it and do the rest.|Aucun paquet SDRangel ne peut être installé par l'agent sur ce système. Installez-le vous-même et appuyez à nouveau sur le bouton : l'agent le trouvera et fera le reste.|Für dieses System gibt es kein SDRangel-Paket, das der Agent installieren kann. Installiere es selbst und drücke die Taste erneut: Der Agent findet es und erledigt den Rest.
El receptor funciona sin sonido: este PC no tiene una salida de sonido que no sea de una radio. Activa los altavoces de este PC. No usa tarjetas de sonido USB, porque podrían ser de una radio.|The receiver works without sound: this PC has no sound output that does not belong to a radio. Enable this PC's speakers. It does not use USB sound cards, because they could belong to a radio.|Le récepteur fonctionne sans son : ce PC n'a aucune sortie audio qui n'appartienne pas à une radio. Activez les haut-parleurs de ce PC. Il n'utilise pas les cartes son USB, car elles pourraient appartenir à une radio.|Der Empfänger läuft ohne Ton: Dieser PC hat keinen Tonausgang, der nicht zu einem Funkgerät gehört. Aktiviere die Lautsprecher dieses PCs. USB-Soundkarten nutzt er nicht, weil sie zu einem Funkgerät gehören könnten.
Esta radio es un receptor: no puede transmitir.|This radio is a receiver: it cannot transmit.|Cette radio est un récepteur : elle ne peut pas émettre.|Dieses Funkgerät ist ein Empfänger: Es kann nicht senden.
Añadir el receptor SDR|Add the SDR receiver|Ajouter le récepteur SDR|SDR-Empfänger hinzufügen
Receptor SDR, solo recepción. SDRangel lo abre y le da la frecuencia, el modo y el sonido: actívalo en Ajustes → SDRangel.|SDR receiver, receive only. SDRangel opens it and gives it frequency, mode and sound: enable it in Settings → SDRangel.|Récepteur SDR, réception seule. SDRangel l'ouvre et lui donne la fréquence, le mode et le son : activez-le dans Réglages → SDRangel.|SDR-Empfänger, nur Empfang. SDRangel öffnet ihn und liefert Frequenz, Betriebsart und Ton: aktiviere ihn unter Einstellungen → SDRangel.
Receptor añadido. Reinicia el agente, dale permiso en Operadores y actívalo en Ajustes → SDRangel.|Receiver added. Restart the agent, give it permission in Operators and enable it in Settings → SDRangel.|Récepteur ajouté. Redémarrez l'agent, donnez-lui l'autorisation dans Opérateurs et activez-le dans Réglages → SDRangel.|Empfänger hinzugefügt. Starte den Agenten neu, gib ihn unter Operatoren frei und aktiviere ihn unter Einstellungen → SDRangel.
{0}, receptor por SDRangel|{0}, receiver through SDRangel|{0}, récepteur via SDRangel|{0}, Empfänger über SDRangel
SDRangel todavía se está preparando.|SDRangel is still being prepared.|SDRangel est encore en préparation.|SDRangel wird noch vorbereitet.
No se ha podido descargar SDRangel. Comprueba la conexión a internet y vuelve a intentarlo.|SDRangel could not be downloaded. Check the internet connection and try again.|SDRangel n'a pas pu être téléchargé. Vérifiez la connexion internet et réessayez.|SDRangel konnte nicht geladen werden. Prüfe die Internetverbindung und versuche es erneut.
El sistema no ha recibido el permiso de administrador y no se ha instalado nada. En un Linux sin pantalla, instala sdrangel desde su terminal.|The system did not get administrator permission and nothing was installed. On a Linux without a screen, install sdrangel from its terminal.|Le système n'a pas reçu l'autorisation d'administrateur et rien n'a été installé. Sur un Linux sans écran, installez sdrangel depuis son terminal.|Das System hat keine Administratorrechte erhalten und nichts wurde installiert. Installiere sdrangel auf einem Linux ohne Bildschirm über dessen Terminal.
El instalador de SDRangel no ha terminado bien. Vuelve a intentarlo.|The SDRangel installer did not finish correctly. Try again.|L'installateur de SDRangel ne s'est pas terminé correctement. Réessayez.|Das SDRangel-Installationsprogramm wurde nicht richtig beendet. Versuche es erneut.
El controlador del receptor no se ha podido instalar. Desconecta el receptor, conéctalo y pulsa «Instalar el controlador del receptor».|The receiver driver could not be installed. Unplug the receiver, plug it in and press “Install the receiver driver”.|Le pilote du récepteur n'a pas pu être installé. Débranchez le récepteur, rebranchez-le et appuyez sur « Installer le pilote du récepteur ».|Der Treiber des Empfängers konnte nicht installiert werden. Ziehe den Empfänger ab, stecke ihn wieder an und drücke „Treiber des Empfängers installieren“.
SDRangel está abierto por su cuenta. Ciérralo y vuelve a intentarlo.|SDRangel is already open on its own. Close it and try again.|SDRangel est déjà ouvert séparément. Fermez-le et réessayez.|SDRangel ist bereits separat geöffnet. Schließe es und versuche es erneut.
No hay ningún puerto libre para SDRangel.|There is no free port for SDRangel.|Aucun port libre pour SDRangel.|Kein freier Port für SDRangel.
SDRangel no encuentra ningún receptor. Comprueba que está conectado, con su controlador, y que otro programa no lo usa. Después pulsa «Volver a abrir SDRangel».|SDRangel finds no receiver. Check that it is connected, has its driver and is not used by another program. Then press “Open SDRangel again”.|SDRangel ne trouve aucun récepteur. Vérifiez qu'il est connecté, avec son pilote, et qu'aucun autre programme ne l'utilise. Appuyez ensuite sur « Rouvrir SDRangel ».|SDRangel findet keinen Empfänger. Prüfe, ob er angeschlossen ist, seinen Treiber hat und kein anderes Programm ihn nutzt. Drücke danach „SDRangel erneut öffnen“.
SDRangel no ha podido arrancar el receptor. Comprueba que está conectado y que otro programa no lo usa. Después pulsa «Volver a abrir SDRangel».|SDRangel could not start the receiver. Check that it is connected and that no other program is using it. Then press “Open SDRangel again”.|SDRangel n'a pas pu démarrer le récepteur. Vérifiez qu'il est connecté et qu'aucun autre programme ne l'utilise. Appuyez ensuite sur « Rouvrir SDRangel ».|SDRangel konnte den Empfänger nicht starten. Prüfe, ob er angeschlossen ist und kein anderes Programm ihn nutzt. Drücke danach „SDRangel erneut öffnen“.
SDRangel no ha podido arrancar.|SDRangel could not start.|SDRangel n'a pas pu démarrer.|SDRangel konnte nicht starten.
No se ha podido preparar SDRangel. Mira el registro de la estación.|SDRangel could not be prepared. Check the station log.|SDRangel n'a pas pu être préparé. Consultez le journal de la station.|SDRangel konnte nicht vorbereitet werden. Sieh im Stationsprotokoll nach.
SDRangel está abierto, pero no recibe.|SDRangel is open but not receiving.|SDRangel est ouvert, mais ne reçoit pas.|SDRangel ist geöffnet, empfängt aber nicht.
Receptor {0}: Windows le ha puesto otro controlador. En el Administrador de dispositivos, desinstala ese dispositivo con su controlador y vuelve a conectarlo.|Receiver {0}: Windows gave it a different driver. In Device Manager, uninstall that device with its driver and plug it in again.|Récepteur {0} : Windows lui a attribué un autre pilote. Dans le Gestionnaire de périphériques, désinstallez cet appareil avec son pilote et rebranchez-le.|Empfänger {0}: Windows hat ihm einen anderen Treiber gegeben. Deinstalliere das Gerät im Geräte-Manager mitsamt Treiber und stecke es wieder an.
Este receptor no recibe por debajo de 24 MHz y no puede seguir a la radio en esta banda. Los RTL-SDR Blog V4 y V4L sí pueden.|This receiver does not receive below 24 MHz and cannot follow the radio on this band. The RTL-SDR Blog V4 and V4L can.|Ce récepteur ne reçoit pas sous 24 MHz et ne peut pas suivre la radio sur cette bande. Les RTL-SDR Blog V4 et V4L le peuvent.|Dieser Empfänger empfängt nicht unter 24 MHz und kann dem Funkgerät auf diesem Band nicht folgen. Die RTL-SDR Blog V4 und V4L können es.
La primera vez SDRangel puede abrir una ventana de configuraciones: ciérrala. Con un Blog V4L en HF, su ventana marca 24 MHz, pero la frecuencia correcta es la que ves en este panel.|The first time, SDRangel may open a configurations window: close it. With a Blog V4L on HF its window shows 24 MHz, but the correct frequency is the one on this panel.|La première fois, SDRangel peut ouvrir une fenêtre de configurations : fermez-la. Avec un Blog V4L en HF, sa fenêtre indique 24 MHz, mais la fréquence correcte est celle de ce panneau.|Beim ersten Mal öffnet SDRangel eventuell ein Fenster mit Konfigurationen: Schließe es. Mit einem Blog V4L auf HF zeigt sein Fenster 24 MHz, richtig ist aber die Frequenz in diesem Panel.
Decodificador CW|CW decoder|Décodeur CW|CW-Decoder
Lee el CW que se oye en el audio de la radio, con cualquier equipo. Funciona mejor con el filtro estrecho y una sola señal.|It reads the CW heard in the radio's audio, with any radio. It works best with a narrow filter and a single signal.|Il lit la CW entendue dans l'audio de la radio, avec tout équipement. Il fonctionne mieux avec un filtre étroit et un seul signal.|Er liest das CW im Audio des Funkgeräts, mit jedem Gerät. Am besten klappt es mit schmalem Filter und nur einem Signal.
Activar decodificador CW|Start CW decoder|Activer le décodeur CW|CW-Decoder starten
Detener decodificador CW|Stop CW decoder|Arrêter le décodeur CW|CW-Decoder stoppen
Texto CW decodificado|Decoded CW text|Texte CW décodé|Dekodierter CW-Text
Tono {0} Hz · {1} WPM|Tone {0} Hz · {1} WPM|Tonalité {0} Hz · {1} WPM|Ton {0} Hz · {1} WPM
Panel de la QMX|QMX panel|Panneau du QMX|QMX-Bedienfeld
Pantalla de la radio|Radio display|Écran de la radio|Anzeige des Funkgeräts
Texto decodificado por la radio|Text decoded by the radio|Texte décodé par la radio|Vom Funkgerät dekodierter Text
Atenuación del AGC|AGC attenuation|Atténuation de l'AGC|AGC-Dämpfung
Protección por ROE|SWR protection|Protection ROS|SWR-Schutz
Activada: la radio no transmite hasta quitarla en la propia radio.|Active: the radio does not transmit until it is cleared on the radio itself.|Active : la radio n'émet pas tant qu'elle n'est pas enlevée sur la radio elle-même.|Aktiv: Das Funkgerät sendet erst wieder, wenn er am Gerät selbst aufgehoben wird.
Sin activar|Not active|Non activée|Nicht aktiv
Posición GPS|GPS position|Position GPS|GPS-Position
Sin posición|No position|Pas de position|Keine Position
Reloj de la radio y diferencia con UTC|Radio clock and difference from UTC|Horloge de la radio et écart avec l'UTC|Uhr des Funkgeräts und Abweichung von UTC
Aplicar RIT|Apply RIT|Appliquer le RIT|RIT anwenden
Quitar RIT|Clear RIT|Enlever le RIT|RIT löschen
Poner el reloj en hora UTC|Set the clock to UTC|Mettre l'horloge à l'heure UTC|Uhr auf UTC stellen
La radio está ocupada: espera a que termine de enviar CW.|The radio is busy: wait until it finishes sending CW.|La radio est occupée : attendez qu'elle finisse d'envoyer la CW.|Das Funkgerät ist beschäftigt: Warte, bis es das CW fertig gesendet hat.
Se van a cambiar {0} ajustes de la radio. Ajustes de la copia que esta radio no tiene o no deja cambiar: {1}.|{0} settings of the radio will be changed. Settings in the copy that this radio does not have or does not let change: {1}.|{0} réglages de la radio vont être modifiés. Réglages de la copie que cette radio n'a pas ou ne laisse pas modifier : {1}.|{0} Einstellungen des Funkgeräts werden geändert. Einstellungen der Kopie, die dieses Funkgerät nicht hat oder nicht ändern lässt: {1}.
Apagado|Off|Désactivé|Aus
Borrar texto|Clear text|Effacer le texte|Text löschen
Espera a que termine la copia de ajustes o cancélala antes de cambiar de radio.|Wait for the settings copy to finish, or cancel it, before changing radio.|Attendez la fin de la copie des réglages ou annulez-la avant de changer de radio.|Warte, bis die Kopie der Einstellungen fertig ist, oder brich sie ab, bevor du das Funkgerät wechselst.
Esta copia es de otra radio.|This copy belongs to another radio.|Cette copie vient d'une autre radio.|Diese Kopie gehört zu einem anderen Funkgerät.
Envío de CW cancelado.|CW sending cancelled.|Envoi de la CW annulé.|CW-Senden abgebrochen.
RIT no válido.|Invalid RIT.|RIT non valide.|Ungültiges RIT.
Esta radio no es una QMX.|This radio is not a QMX.|Cette radio n'est pas un QMX.|Dieses Funkgerät ist kein QMX.
Pon la radio en CW para enviar CW.|Put the radio in CW to send CW.|Mettez la radio en CW pour envoyer de la CW.|Stelle das Funkgerät auf CW, um CW zu senden.
La radio se ha bloqueado por ROE alta. Revisa la antena o la carga y quita el bloqueo en la propia radio: apágala y enciéndela.|The radio has locked itself because of high SWR. Check the antenna or the load and clear the lock on the radio: switch it off and on.|La radio s’est bloquée à cause d’un ROS élevé. Vérifie l’antenne ou la charge et lève le blocage sur la radio : éteins-la et rallume-la.|Das Funkgerät hat sich wegen hohem SWR gesperrt. Prüfe die Antenne oder die Kunstantenne und hebe die Sperre am Gerät auf: aus- und einschalten.
Pon la radio en modo DATA para transmitir en digital.|Put the radio in DATA mode to transmit digital modes.|Mettez la radio en mode DATA pour émettre en numérique.|Stelle das Funkgerät auf DATA, um digital zu senden.
Mensaje WSPR no válido: indicativo, locator de 4 caracteres y potencia en dBm.|Invalid WSPR message: callsign, 4-character locator and power in dBm.|Message WSPR non valide : indicatif, locator de 4 caractères et puissance en dBm.|Ungültige WSPR-Nachricht: Rufzeichen, vierstelliger Locator und Leistung in dBm.
WSPR: indicativo, locator de 4 caracteres y potencia en dBm. El audio va de 1400 a 1600 Hz y cada pulsación emite una sola vez, unos 110 segundos seguidos: comprueba antes la antena y la potencia.|WSPR: callsign, 4-character locator and power in dBm. The audio goes from 1400 to 1600 Hz and each press transmits once, for about 110 seconds without a break: check the antenna and the power first.|WSPR : indicatif, locator de 4 caractères et puissance en dBm. L'audio va de 1400 à 1600 Hz et chaque appui émet une seule fois, environ 110 secondes d'affilée : vérifiez d'abord l'antenne et la puissance.|WSPR: Rufzeichen, vierstelliger Locator und Leistung in dBm. Das Audio liegt zwischen 1400 und 1600 Hz, und jeder Tastendruck sendet einmal, rund 110 Sekunden ohne Pause: Prüfe vorher Antenne und Leistung.
Guardar los ajustes en un archivo|Save the settings to a file|Enregistrer les réglages dans un fichier|Einstellungen in einer Datei speichern
Restaurar los ajustes de un archivo|Restore the settings from a file|Restaurer les réglages d'un fichier|Einstellungen aus einer Datei wiederherstellen
Archivo de ajustes|Settings file|Fichier de réglages|Einstellungsdatei
Copia cancelada.|Copy cancelled.|Copie annulée.|Kopie abgebrochen.
Restauración cancelada.|Restore cancelled.|Restauration annulée.|Wiederherstellung abgebrochen.
Leyendo los ajustes: {0} / {1}|Reading the settings: {0} / {1}|Lecture des réglages : {0} / {1}|Einstellungen werden gelesen: {0} / {1}
Ajustes guardados: {0} / {1}|Settings saved: {0} / {1}|Réglages enregistrés : {0} / {1}|Gespeicherte Einstellungen: {0} / {1}
Comparando con la radio: {0} / {1}|Comparing with the radio: {0} / {1}|Comparaison avec la radio : {0} / {1}|Vergleich mit dem Funkgerät: {0} / {1}
Restaurando los ajustes: {0} / {1}|Restoring the settings: {0} / {1}|Restauration des réglages : {0} / {1}|Einstellungen werden wiederhergestellt: {0} / {1}
Ajustes restaurados: {0} / {1}. Sin aplicar: {2}|Settings restored: {0} / {1}. Not applied: {2}|Réglages restaurés : {0} / {1}. Non appliqués : {2}|Wiederhergestellte Einstellungen: {0} / {1}. Nicht angewendet: {2}
Ajustes restaurados: {0} / {1}|Settings restored: {0} / {1}|Réglages restaurés : {0} / {1}|Wiederhergestellte Einstellungen: {0} / {1}
La radio ya tiene los ajustes de la copia.|The radio already has the settings of the copy.|La radio a déjà les réglages de la copie.|Das Funkgerät hat bereits die Einstellungen der Kopie.
Este archivo no es una copia de ajustes.|This file is not a settings copy.|Ce fichier n'est pas une copie de réglages.|Diese Datei ist keine Kopie von Einstellungen.
Esta copia es de otra familia de radios.|This copy belongs to another family of radios.|Cette copie vient d'une autre famille de radios.|Diese Kopie gehört zu einer anderen Funkgerätefamilie.
`.trim().split("\n").map(line => line.split("|")));
  root.BricohamsUITranslations = entries;
  if (typeof module === "object" && module.exports) module.exports = entries;
})(typeof globalThis === "object" ? globalThis : this);
