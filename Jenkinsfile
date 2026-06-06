pipeline {
    agent any

    environment {
        REMOTE_DIR = '/root/addons/Sungrow-power-plant'
    }

    stages {
        stage('Verify Credentials') {
            steps {
                withCredentials([
                    string(credentialsId: 'HomeAssistantServer', variable: 'HA_SERVER'),
                    usernamePassword(credentialsId: 'HomeAssistantSSH', usernameVariable: 'HA_USER', passwordVariable: 'HA_PASS')
                ]) {
                    sh """
                        echo "================================================================"
                        echo " 🔍 VERIFY CREDENTIALS"
                        echo "================================================================"
                        echo " HA_SERVER : \$HA_SERVER"
                        echo " HA_USER   : \$HA_USER"
                        echo " HA_PASS   : [set=\$([ -n \"\$HA_PASS\" ] && echo YES || echo NO)]"
                        echo "================================================================"
                    """
                }
            }
        }

        stage('Checkout') {
            steps {
                echo "================================================================"
                echo " 📥 CHECKOUT"
                echo " Branch  : ${env.GIT_BRANCH ?: 'main'}"
                echo " Commit  : ${env.GIT_COMMIT ?: 'N/A'}"
                echo " Job     : ${env.JOB_NAME} #${env.BUILD_NUMBER}"
                echo "================================================================"
                checkout scm
                echo "✅ Checkout complete."
            }
        }

        stage('Deploy to Home Assistant') {
            steps {
                withCredentials([
                    string(credentialsId: 'HomeAssistantServer', variable: 'HA_SERVER'),
                    usernamePassword(credentialsId: 'HomeAssistantSSH', usernameVariable: 'HA_USER', passwordVariable: 'HA_PASS')
                ]) {
                    sh """
                        echo "================================================================"
                        echo " 🚀 DEPLOY TO HOME ASSISTANT"
                        echo " Target  : \$HA_SERVER"
                        echo " Remote  : ${env.REMOTE_DIR}"
                        echo "================================================================"

                        SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"

                        # ── SSH_ASKPASS helper (same as localInstall.sh) ──────
                        ASKPASS_SCRIPT="\$(mktemp /tmp/ssh_askpass_XXXXXX.sh)"
                        echo "#!/bin/bash" > "\${ASKPASS_SCRIPT}"
                        echo "echo '\$HA_PASS'" >> "\${ASKPASS_SCRIPT}"
                        chmod +x "\${ASKPASS_SCRIPT}"
                        export SSH_ASKPASS="\${ASKPASS_SCRIPT}"
                        export SSH_ASKPASS_REQUIRE=force
                        export DISPLAY=:0

                        run_ssh() { SSH_ASKPASS="\${ASKPASS_SCRIPT}" DISPLAY=:0 ssh  \$SSH_OPTS "\$@"; }
                        run_scp() { SSH_ASKPASS="\${ASKPASS_SCRIPT}" DISPLAY=:0 scp -O \$SSH_OPTS "\$@"; }

                        echo "[INFO] Creating remote directories..."
                        run_ssh \$HA_USER@\$HA_SERVER \
                            "mkdir -p ${env.REMOTE_DIR}/server/routes ${env.REMOTE_DIR}/public"
                        echo "[OK]   Remote directories ready."

                        echo "[INFO] Copying root project files..."
                        for FILE in Dockerfile config.yaml build.yaml run.sh apparmor.txt icon.png logo.png; do
                            echo "  -> \$FILE"
                            run_scp "\$FILE" \$HA_USER@\$HA_SERVER:${env.REMOTE_DIR}/\$FILE
                        done
                        echo "[OK]   Root files copied."

                        echo "[INFO] Copying server/ folder..."
                        run_scp -r server/ \$HA_USER@\$HA_SERVER:${env.REMOTE_DIR}/
                        echo "[OK]   server/ copied."

                        echo "[INFO] Copying public/ folder..."
                        run_scp -r public/ \$HA_USER@\$HA_SERVER:${env.REMOTE_DIR}/
                        echo "[OK]   public/ copied."

                        echo "[INFO] Fixing line endings and permissions..."
                        run_ssh \$HA_USER@\$HA_SERVER \
                            "find ${env.REMOTE_DIR} -type f \\( -name '*.sh' -o -name '*.js' -o -name '*.json' -o -name '*.yaml' -o -name '*.css' -o -name '*.html' \\) -exec sed -i 's/\\r//' {} +"
                        run_ssh \$HA_USER@\$HA_SERVER "chmod +x ${env.REMOTE_DIR}/run.sh"
                        echo "[OK]   Line endings fixed, run.sh is executable."

                        rm -f "\${ASKPASS_SCRIPT}"
                        echo "[INFO] Deployment complete."
                    """
                }
                echo "✅ Deploy stage complete."
            }
        }

        stage('Reload Add-on in Home Assistant') {
            steps {
                withCredentials([
                    string(credentialsId: 'HomeAssistantServer', variable: 'HA_SERVER'),
                    usernamePassword(credentialsId: 'HomeAssistantSSH', usernameVariable: 'HA_USER', passwordVariable: 'HA_PASS')
                ]) {
                    sh """
                        echo "================================================================"
                        echo " 🔄 RELOAD ADD-ON"
                        echo " Add-on  : local_sungrow_power_plant"
                        echo "================================================================"

                        SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"

                        ASKPASS_SCRIPT="\$(mktemp /tmp/ssh_askpass_XXXXXX.sh)"
                        echo "#!/bin/bash" > "\${ASKPASS_SCRIPT}"
                        echo "echo '\$HA_PASS'" >> "\${ASKPASS_SCRIPT}"
                        chmod +x "\${ASKPASS_SCRIPT}"
                        export SSH_ASKPASS="\${ASKPASS_SCRIPT}"
                        export SSH_ASKPASS_REQUIRE=force
                        export DISPLAY=:0

                        echo "[INFO] Restarting Sungrow add-on via ha CLI..."
                        SSH_ASKPASS="\${ASKPASS_SCRIPT}" DISPLAY=:0 ssh \$SSH_OPTS \$HA_USER@\$HA_SERVER \
                            "ha addons restart local_sungrow_power_plant || true"
                        echo "[OK]   Restart command sent."

                        rm -f "\${ASKPASS_SCRIPT}"
                    """
                }
                echo "✅ Add-on reload complete."
            }
        }
    }

    post {
        success {
            echo "================================================================"
            echo " ✅ BUILD SUCCEEDED"
            echo " Job     : ${env.JOB_NAME} #${env.BUILD_NUMBER}"
            echo " URL     : ${env.BUILD_URL}"
            echo "================================================================"
        }
        failure {
            echo "================================================================"
            echo " ❌ BUILD FAILED"
            echo " Job     : ${env.JOB_NAME} #${env.BUILD_NUMBER}"
            echo " URL     : ${env.BUILD_URL}"
            echo "================================================================"
        }
        always {
            echo "--- Sending notification email ---"
            withCredentials([string(credentialsId: 'JenkinsEmail', variable: 'JENKINS_EMAIL')]) {
                emailext(
                    subject: "Build ${currentBuild.fullDisplayName} - ${currentBuild.currentResult}",
                    body: """Build Details:
                - Project: ${env.JOB_NAME}
                - Build Number: ${env.BUILD_NUMBER}
                - Status: ${currentBuild.currentResult}
                - URL: ${env.BUILD_URL}""",
                    to: "${JENKINS_EMAIL}"
                )
            }
        }
    }
}
