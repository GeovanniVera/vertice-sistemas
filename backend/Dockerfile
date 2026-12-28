FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
COPY vertice-core-model/pom.xml vertice-core-model/pom.xml
COPY vertice-engine-power/pom.xml vertice-engine-power/pom.xml
COPY vertice-engine-l1/pom.xml vertice-engine-l1/pom.xml
COPY vertice-engine-l2/pom.xml vertice-engine-l2/pom.xml
COPY vertice-engine-l3/pom.xml vertice-engine-l3/pom.xml
COPY vertice-engine-l4/pom.xml vertice-engine-l4/pom.xml
COPY vertice-engine-l5l7/pom.xml vertice-engine-l5l7/pom.xml
COPY vertice-engine-l2l3/pom.xml vertice-engine-l2l3/pom.xml
COPY vertice-engine-economy/pom.xml vertice-engine-economy/pom.xml
COPY app-server/pom.xml app-server/pom.xml
RUN mvn dependency:go-offline -B
COPY vertice-core-model/src vertice-core-model/src
COPY vertice-engine-power/src vertice-engine-power/src
COPY vertice-engine-l1/src vertice-engine-l1/src
COPY vertice-engine-l2/src vertice-engine-l2/src
COPY vertice-engine-l3/src vertice-engine-l3/src
COPY vertice-engine-l4/src vertice-engine-l4/src
COPY vertice-engine-l5l7/src vertice-engine-l5l7/src
COPY vertice-engine-l2l3/src vertice-engine-l2l3/src
COPY vertice-engine-economy/src vertice-engine-economy/src
COPY app-server/src app-server/src
RUN mvn clean package -DskipTests -B

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/app-server/target/*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
